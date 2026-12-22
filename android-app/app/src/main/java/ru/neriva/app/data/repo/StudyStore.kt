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

@Serializable
private data class StudyBinding(val owner: String, val cacheOwner: String, val cookieTag: String)

internal class StudyStore(
    private val get: (String) -> String?,
    private val currentCookie: () -> String,
    private val put: (String, String?) -> Unit,
) {
    // V1 names were untyped login/Telegram IDs, with no proof of profile incarnation.
    // Do not relabel unidentified decks or event queues as belonging to this login.
    private val bindingKey = "study_identity_v2"
    private fun sessionTag(cookie: String) = cookie.takeIf { it.isNotBlank() }?.let(::phrasebookProfile)
    private fun verified(binding: StudyBinding?): StudyBinding? =
        binding?.takeIf { it.cookieTag == sessionTag(currentCookie()) }

    @Volatile private var binding =
        verified(get(bindingKey)?.let { runCatching { Json.decodeFromString<StudyBinding>(it) }.getOrNull() })
    private val active = MutableStateFlow(binding?.cacheOwner)
    val owners = active.asStateFlow()
    private val changes = MutableStateFlow(0L)
    val revision = changes.asStateFlow()
    val owner get() = verified(binding)?.cacheOwner
    private val sending = Mutex()
    private val sendingEvents = Mutex()
    private fun key(id: String) = "study_v2:" + phrasebookProfile(id)

    @Synchronized fun activate(actor: PhrasebookActor?) {
        val next = actor?.takeIf { it.cacheOwner.isNotBlank() && it.owner.isNotBlank() }
            ?.let { a -> sessionTag(a.cookie)?.let { StudyBinding(a.owner, a.cacheOwner, it) } }
        // An older session request must not overwrite the newer local identity.
        if (actor != null && verified(next) == null) return
        setBinding(next)
    }

    private fun setBinding(next: StudyBinding?) {
        if (binding == next && (next != null || get(bindingKey) == null)) return
        put(bindingKey, next?.let { Json.encodeToString(it) })
        binding = next
        active.value = next?.cacheOwner
    }

    @Synchronized fun clearActive(expected: PhrasebookActor? = null) {
        if (expected == null || binding?.let {
                it.cacheOwner == expected.cacheOwner && it.cookieTag == sessionTag(expected.cookie)
            } == true
        ) setBinding(null)
    }

    @Synchronized fun deleteProfile(cacheOwner: String) {
        require(cacheOwner.isNotBlank())
        put(key(cacheOwner), null)
        if (binding?.cacheOwner == cacheOwner) setBinding(null)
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

    @Synchronized private fun snapshotFor(id: String): Pair<StudyBinding, StudyState>? {
        val entry = verified(binding)?.takeIf { it.cacheOwner == id } ?: return null
        return entry to read(id)
    }

    private fun stillOwns(entry: StudyBinding): Boolean = verified(binding) === entry

    @Synchronized private fun applyReceipt(entry: StudyBinding, change: (StudyState) -> StudyState): Boolean {
        if (!stillOwns(entry)) return false
        update(entry.cacheOwner, change)
        return true
    }

    suspend fun syncStudyEvents(id: String, send: suspend (StudyEvent) -> Boolean) = sendingEvents.withLock {
        val (entry, snapshot) = snapshotFor(id) ?: return@withLock
        for (event in snapshot.events) {
            if (!stillOwns(entry) || !send(event.copy(owner = entry.owner))) break
            if (!applyReceipt(entry) { state -> state.copy(events = state.events.filterNot { it.id == event.id }) }) break
        }
    }

    suspend fun sync(id: String, send: suspend (StudyBatch) -> Int) = sending.withLock {
        val (entry, snapshot) = snapshotFor(id) ?: return@withLock
        for (batch in snapshot.pending.chunked(100)) {
            if (!stillOwns(entry) || send(StudyBatch(entry.owner, batch)) != batch.size) break
            val confirmed = batch.mapTo(mutableSetOf()) { it.id }
            if (!applyReceipt(entry) { state -> state.copy(pending = state.pending.filterNot { it.id in confirmed }) }) break
        }
    }
}
