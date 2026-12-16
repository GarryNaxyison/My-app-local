package ru.neriva.app.ui.screens

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import retrofit2.HttpException
import ru.neriva.app.data.api.LearningReview
import ru.neriva.app.data.api.LessonTextRetryResponse
import ru.neriva.app.data.api.LessonTextTransferCheckRequest
import ru.neriva.app.data.api.LessonTextTransferEnrollmentRequest
import ru.neriva.app.data.api.LessonTextTransferEnrollmentResponse
import ru.neriva.app.data.repo.PhrasebookActor

private fun JsonElement?.transferField(key: String): String? =
    ((this as? JsonObject)?.get(key) as? JsonPrimitive)?.takeIf { it.isString }?.content

private fun String.transferHex(length: Int) =
    this.length == length && all { it in '0'..'9' || it in 'a'..'f' }

private fun String.transferReviewId() =
    startsWith("mistake:") && removePrefix("mistake:").transferHex(64)

private fun String.transferInstant(): Instant? = runCatching { Instant.parse(this) }.getOrNull()

private fun String.validTransferToken(length: Int, expiry: Instant, now: Instant, expected: String? = null): Boolean {
    if (this.length > 180 || expiry <= now || expiry > now.plusSeconds(16 * 60) || expiry.nano != 0) return false
    val fields = split(".")
    return fields.size == 3 && fields[0].transferHex(length) && (expected == null || fields[0] == expected) &&
        fields[1].toLongOrNull() == expiry.epochSecond && fields[2].transferHex(64)
}

private fun Exception.transferUnavailable(): Boolean =
    (this as? HttpException)?.code() in setOf(400, 401, 403, 404, 405, 409, 410)

internal data class LessonTextTransferEnrollment(
    val originReviewId: String,
    val enrollmentProof: String,
    val expiresAt: Instant,
)

/** The P1 draft is never part of enrollment. This state is owned by one live P1 result. */
internal class LessonTextTransferEnrollmentSession(private val now: () -> Instant) {
    var offer by mutableStateOf<LessonTextTransferEnrollment?>(null)
        private set
    var scheduledAt by mutableStateOf<Instant?>(null)
        private set
    var busy by mutableStateOf(false)
        private set
    var failed by mutableStateOf(false)
        private set
    private var scope: LessonTextRetryScope? = null
    private var generation = 0L

    fun accept(raw: JsonElement?, owner: LessonTextRetryScope, challengeExpiry: Instant) {
        reset()
        val id = raw.transferField("origin_review_id")?.takeIf { it.transferReviewId() } ?: return
        val expiry = raw.transferField("expires_at")?.transferInstant() ?: return
        val proof = raw.transferField("enrollment_proof")?.takeIf {
            expiry <= challengeExpiry && it.validTransferToken(32, expiry, now(), owner.attempt)
        } ?: return
        scope = owner
        offer = LessonTextTransferEnrollment(id, proof, expiry)
    }

    fun active(current: LessonTextRetryScope?): LessonTextTransferEnrollment? =
        offer?.takeIf { current != null && scope == current && it.expiresAt > now() }

    fun reconcile(current: LessonTextRetryScope?) {
        if (scope != null && (scope != current || (offer != null && active(current) == null))) reset()
    }

    fun reset() {
        generation++
        scope = null
        offer = null
        scheduledAt = null
        busy = false
        failed = false
    }

    suspend fun enroll(
        current: () -> LessonTextRetryScope?,
        send: suspend (String, LessonTextTransferEnrollmentRequest) -> LessonTextTransferEnrollmentResponse,
    ) {
        val owner = current()
        reconcile(owner)
        if (owner == null) return
        val eligible = active(owner) ?: return
        if (busy) return
        val ticket = ++generation
        busy = true
        failed = false
        fun stillAccepting(): Boolean {
            if (ticket != generation) return false
            reconcile(current())
            return ticket == generation
        }
        try {
            val answer = send(owner.actor.cookie,
                LessonTextTransferEnrollmentRequest(eligible.originReviewId, eligible.enrollmentProof))
            if (!stillAccepting()) return
            val due = answer.dueAt.transferInstant()
            if (answer.status == "scheduled" && due != null) {
                offer = null
                scheduledAt = due
            } else {
                failed = true
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            if (!stillAccepting()) return
            if (error.transferUnavailable()) reset() else failed = true
        } finally {
            if (ticket == generation) busy = false
        }
    }
}

internal data class TodayTextTransferScope(
    val actor: PhrasebookActor,
    val learningLanguage: String,
    val interfaceLanguage: String,
    val languageGeneration: Long,
) {
    val supported: Boolean get() = learningLanguage == "en" && (interfaceLanguage == "ru" || interfaceLanguage == "en")
}

internal data class TodayTextTransferAction(
    val originReviewId: String,
    val challengeId: String,
    val expiresAt: Instant,
    val instruction: String,
)

internal data class TodayTextTransferContext(val scope: TodayTextTransferScope, val action: TodayTextTransferAction)

internal fun todayTextTransferContext(item: LearningReview, scope: TodayTextTransferScope, now: Instant): TodayTextTransferContext? {
    if (!scope.supported || item.source != "mistake" || item.status != "due" ||
        !item.id.transferReviewId() || item.dueAt.transferInstant()?.let { it > now } != false
    ) return null
    val wire = item.textTransfer
    if (wire.transferField("level") != "A2") return null
    val expiry = wire.transferField("expires_at")?.transferInstant() ?: return null
    val challenge = wire.transferField("challenge_id")?.takeIf { it.validTransferToken(64, expiry, now) } ?: return null
    val instruction = wire.transferField("instruction")?.trim()?.takeIf { it.isNotEmpty() && it.length <= 400 } ?: return null
    return TodayTextTransferContext(scope, TodayTextTransferAction(item.id, challenge, expiry, instruction))
}

/** No saved state, navigation parameters, background sync, or optimistic progress. */
internal class TodayTextTransferSession(
    private val expected: TodayTextTransferContext,
    private val now: () -> Instant = Instant::now,
) {
    var opened by mutableStateOf(false)
        private set
    var draft by mutableStateOf("")
        private set
    var result by mutableStateOf<LessonTextRetryFeedback?>(null)
        private set
    var busy by mutableStateOf(false)
        private set
    var failed by mutableStateOf(false)
        private set
    var unavailable by mutableStateOf(false)
        private set
    private var generation = 0L
    private var disposed = false
    val accepted get() = result?.outcome == LessonTextRetryOutcome.Accepted

    fun available(current: TodayTextTransferContext?): Boolean =
        !disposed && expected == current && !unavailable && !accepted && expected.action.expiresAt > now()

    fun open(current: TodayTextTransferContext?) {
        reconcile(current)
        if (available(current)) opened = true
    }

    fun edit(text: String) {
        if (!opened || busy || disposed || accepted || unavailable) return
        draft = text
        failed = false
        result = null
    }

    fun close() {
        generation++
        opened = false
        draft = ""
        result = null
        busy = false
        failed = false
    }

    private fun revoke() {
        generation++
        unavailable = true
        draft = ""
        result = null
        busy = false
        failed = false
    }

    fun dispose() {
        disposed = true
        close()
    }

    fun reconcile(current: TodayTextTransferContext?) {
        if (disposed || expected != current) close()
        else if (!unavailable && !accepted && expected.action.expiresAt <= now()) revoke()
    }

    suspend fun check(
        current: () -> TodayTextTransferContext?,
        send: suspend (String, LessonTextTransferCheckRequest) -> LessonTextRetryResponse,
    ) {
        val live = current()
        reconcile(live)
        if (!available(live) || !opened || busy || !draft.canCheckLessonTextRetry()) return
        val ticket = ++generation
        result = null
        failed = false
        busy = true
        fun stillAccepting(): Boolean {
            if (ticket != generation) return false
            reconcile(current())
            return ticket == generation
        }
        try {
            val request = LessonTextTransferCheckRequest(expected.action.originReviewId, expected.action.challengeId, draft.trim())
            val response = send(expected.scope.actor.cookie, request)
            if (!stillAccepting()) return
            val outcome = when (response.outcome) {
                "accepted" -> LessonTextRetryOutcome.Accepted
                "not_checked" -> LessonTextRetryOutcome.NotChecked
                else -> null
            }
            if (outcome != null && response.feedback.isNotBlank()) result = LessonTextRetryFeedback(outcome, response.feedback)
            else failed = true
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            if (!stillAccepting()) return
            if (error.transferUnavailable()) revoke() else failed = true
        } finally {
            if (ticket == generation) busy = false
        }
    }
}
