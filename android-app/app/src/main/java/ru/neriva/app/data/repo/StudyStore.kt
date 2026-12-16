package ru.neriva.app.data.repo

import java.security.MessageDigest
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import ru.neriva.app.data.model.*

internal fun SessionData.studyOwner(): String? = if (!authenticated) null else
    account?.login?.takeIf { it.isNotBlank() } ?: user?.telegramAccount?.id?.toString()

@Serializable
internal data class StudyCard(val id: String, val title: String, val answer: String, val example: String = "")

internal val travelCards = listOf(
    StudyCard("trip:reservation", "reservation", "бронирование", "I have a reservation."),
    StudyCard("trip:ticket", "ticket", "билет", "I need a ticket for the next train."),
    StudyCard("trip:menu", "menu", "меню", "Could I see the menu before I order?"),
)

internal suspend fun studyWords(
    load: suspend (Int) -> ru.neriva.app.data.api.VocabularyResponse,
): List<VocabularyItem> {
    val first = load(0)
    val words = first.items.orEmpty().toMutableList()
    for (page in 1 until (first.totalPages ?: 1).coerceAtMost(10)) {
        if (words.size >= 100) break
        words += load(page).items.orEmpty()
    }
    return words.take(100)
}

internal fun studyCards(phrases: List<PhrasebookItem>, words: List<VocabularyItem>): List<StudyCard> =
    (phrases.map { StudyCard("phrase:" + it.id, it.phrase, it.translation.orEmpty().ifBlank { it.note.orEmpty() }) } +
        words.map { StudyCard("word:" + it.id.ifBlank { it.word }, it.word, it.translation.orEmpty(), it.example.orEmpty()) })
        .filter { it.title.isNotBlank() && it.answer.isNotBlank() && !it.id.endsWith(":") }
        .distinctBy { it.id }

@Serializable
data class StudyAttempt(val id: String, @SerialName("card_id") val cardId: String, val remembered: Boolean)

@Serializable
data class StudyBatch(val owner: String, val attempts: List<StudyAttempt>)

@Serializable
data class StudyReceipt(val accepted: Int = 0)

@Serializable
data class StudyEvent(
    val id: String,
    @SerialName("attempt_id") val attemptId: String,
    val stage: String,
    val owner: String = "",
    @OptIn(ExperimentalSerializationApi::class)
    @EncodeDefault(EncodeDefault.Mode.NEVER) val format: String = "",
)

@Serializable
data class StudyEventReceipt(val stored: Boolean = false)

@Serializable
internal data class StudyState(
    val activeLessonId: String = "",
    val tripId: String = "",
    val tracked: Set<String> = emptySet(),
    val events: List<StudyEvent> = emptyList(),
    val step: Int = 0,
    val cards: List<StudyCard> = emptyList(),
    val position: Int = 0,
    val pending: List<StudyAttempt> = emptyList(),
) {
    fun startTrip(restart: Boolean = false): StudyState {
        if (!restart && (step != 0 || tripId.isNotEmpty())) return this
        return copy(step = 0, tripId = UUID.randomUUID().toString(), tracked = emptySet())
            .trackTrip("travel_started")
    }

    fun beginLesson(id: String, task: String?): StudyState {
        if (id.isBlank() || task.isNullOrBlank() || activeLessonId == id) return this
        val start = StudyEvent(UUID.randomUUID().toString(), id, "lesson_started")
        return copy(activeLessonId = id, events = events + start)
    }

    fun finishLesson(id: String, feedback: String?, voice: Boolean = false): StudyState {
        if (id.isBlank() || activeLessonId != id || feedback.isNullOrBlank()) return this
        val checked = StudyEvent(UUID.randomUUID().toString(), id, "answer_checked", format = if (voice) "voice" else "text")
        return copy(activeLessonId = "", events = events + checked)
    }

    fun chooseScene(topic: String): StudyState {
        if (events.any { it.stage == "roleplay_selected" && it.format == topic }) return this
        val event = StudyEvent(UUID.randomUUID().toString(), "", "roleplay_selected", format = topic)
        return copy(events = events + event)
    }

    fun trackTrip(stage: String): StudyState {
        if (tripId.isEmpty() || stage in tracked) return this
        if (stage != "travel_started" && step != travelCards.size) return this
        val event = StudyEvent(UUID.randomUUID().toString(), tripId, stage)
        return copy(tracked = tracked + stage, events = events + event)
    }

    fun answerTravel(choice: String): StudyState {
        if (travelCards.getOrNull(step)?.title != choice) return this
        val next = startTrip().copy(step = step + 1)
        return if (next.step == travelCards.size) next.trackTrip("travel_completed") else next
    }

    fun withTrip(): StudyState {
        val merged = (travelCards + cards).distinctBy { it.id }
        require(merged.size <= 100)
        return copy(cards = merged, position = 0)
    }

    fun grade(remembered: Boolean): StudyState {
        val card = cards.getOrNull(position) ?: return this
        val digest = MessageDigest.getInstance("SHA-256").digest(card.id.toByteArray())
            .joinToString("") { (it.toInt() and 255).toString(16).padStart(2, '0') }
        val attempt = StudyAttempt(UUID.randomUUID().toString(), digest, remembered)
        return copy(position = (position + 1) % cards.size, pending = pending + attempt)
    }
}

internal class StudyStore(
    private val get: (String) -> String?,
    private val put: (String, String?) -> Unit,
) {
    private val active = MutableStateFlow(get("study_owner"))
    val owners = active.asStateFlow()
    private val changes = MutableStateFlow(0L)
    val revision = changes.asStateFlow()
    val owner get() = active.value
    private val sending = Mutex()
    private fun key(id: String) = "study_v1:$id"

    @Synchronized fun activate(id: String?) {
        if (owner == id) return
        put("study_owner", id)
        active.value = id
    }

    @Synchronized fun clearActive(delete: Boolean = false) {
        if (delete) owner?.let { deleteProfile(it) }
        activate(null)
    }

    @Synchronized fun deleteProfile(id: String) {
        put(key(id), null)
        if (owner == id) activate(null)
    }

    @Synchronized fun read(id: String): StudyState {
        check(id == owner && id.isNotBlank())
        return get(key(id))?.let { Json.decodeFromString<StudyState>(it) } ?: StudyState()
    }

    @Synchronized fun update(id: String, change: (StudyState) -> StudyState): StudyState {
        val next = change(read(id))
        require(next.cards.size <= 100 && next.step in 0..travelCards.size)
        put(key(id), Json.encodeToString(next))
        changes.value++
        return next
    }

    private val sendingEvents = Mutex()

    suspend fun syncStudyEvents(id: String, send: suspend (StudyEvent) -> Boolean) = sendingEvents.withLock {
        if (owner != id) return@withLock
        for (event in read(id).events) {
            if (owner != id || !send(event.copy(owner = id)) || owner != id) break
            update(id) { state -> state.copy(events = state.events.filterNot { it.id == event.id }) }
        }
    }

    suspend fun sync(id: String, send: suspend (StudyBatch) -> Int) = sending.withLock {
        if (owner != id) return@withLock
        for (batch in read(id).pending.chunked(100)) {
            if (owner != id || send(StudyBatch(id, batch)) != batch.size) break
            if (owner != id) break
            val confirmed = batch.mapTo(mutableSetOf()) { it.id }
            update(id) { state -> state.copy(pending = state.pending.filterNot { it.id in confirmed }) }
        }
    }
}
