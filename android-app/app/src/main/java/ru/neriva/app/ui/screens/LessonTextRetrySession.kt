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
import ru.neriva.app.data.api.LessonResponse
import ru.neriva.app.data.api.LessonTextRetryRequest
import ru.neriva.app.data.api.LessonTextRetryResponse
import ru.neriva.app.data.repo.PhrasebookActor

internal data class LessonTextRetryScope(
    val actor: PhrasebookActor,
    val lessonId: String,
    val attempt: String,
    val learningLanguage: String,
    val interfaceLanguage: String,
    val languageGeneration: Long,
)

internal data class LessonTextRetryChallenge(
    val id: String,
    val expiresAt: Instant,
    val instruction: String,
)

internal enum class LessonTextRetryOutcome { Accepted, NotChecked }

internal data class LessonTextRetryFeedback(val outcome: LessonTextRetryOutcome, val feedback: String)

private fun JsonElement?.retryField(key: String): String? =
    ((this as? JsonObject)?.get(key) as? JsonPrimitive)?.takeIf { it.isString }?.content

private fun String.isLowerHex(length: Int): Boolean =
    this.length == length && all { it in '0'..'9' || it in 'a'..'f' }

internal fun String.canCheckLessonTextRetry(): Boolean =
    trim().let { it.isNotEmpty() && it.codePointCount(0, it.length) <= 200 }

/** Owned by one lesson composition. Never save the capability, scope, or result. */
internal class LessonTextRetrySession(private val now: () -> Instant = Instant::now) {
    val enrollment = LessonTextTransferEnrollmentSession(now)
    var offer by mutableStateOf<LessonTextRetryChallenge?>(null)
        private set
    var result by mutableStateOf<LessonTextRetryFeedback?>(null)
        private set
    var busy by mutableStateOf(false)
        private set
    var failed by mutableStateOf(false)
        private set

    private var origin: LessonTextRetryScope? = null
    private var generation = 0L
    private var disposed = false

    fun offer(response: LessonResponse, captured: LessonTextRetryScope?, current: LessonTextRetryScope?) {
        if (disposed || captured == null || captured != current || response.fromVoice || response.feedback.isNullOrBlank() ||
            captured.learningLanguage != "en" || captured.interfaceLanguage !in setOf("en", "ru") ||
            response.textRetryProfile.retryField("learning_language") != captured.learningLanguage ||
            response.textRetryProfile.retryField("interface_language") != captured.interfaceLanguage
        ) return
        val raw = response.textRetry
        val source = raw.retryField("source_lesson_attempt_id")
        if (source != captured.attempt || !captured.attempt.isLowerHex(32) || raw.retryField("level") != "A2") return
        val id = raw.retryField("challenge_id")?.takeIf { it.isLowerHex(64) } ?: return
        val instruction = raw.retryField("instruction")?.trim()?.takeIf { it.isNotEmpty() && it.length <= 400 } ?: return
        val expiry = runCatching { Instant.parse(raw.retryField("expires_at") ?: return) }.getOrNull() ?: return
        val clock = now()
        if (expiry <= clock || expiry > clock.plusSeconds(16 * 60)) return
        clear()
        origin = captured
        offer = LessonTextRetryChallenge(id, expiry, instruction)
    }

    fun active(current: LessonTextRetryScope?): LessonTextRetryChallenge? =
        offer?.takeIf { !disposed && current != null && origin == current && now() < it.expiresAt }

    fun reconcile(current: LessonTextRetryScope?) {
        if (offer != null && active(current) == null) clear()
        else enrollment.reconcile(current)
    }

    private fun clear() {
        discardResult()
        offer = null
        origin = null
    }

    fun discardResult() {
        generation++
        enrollment.reset()
        result = null
        busy = false
        failed = false
    }

    fun dispose() {
        disposed = true
        clear()
    }

    suspend fun check(
        draft: String,
        current: () -> LessonTextRetryScope?,
        send: suspend (String, LessonTextRetryRequest) -> LessonTextRetryResponse,
    ) {
        val scope = current()
        reconcile(scope)
        val challenge = active(scope) ?: return
        if (scope == null || busy || !draft.canCheckLessonTextRetry()) return
        val ticket = ++generation
        enrollment.reset()
        result = null
        failed = false
        busy = true
        fun stillAccepting(): Boolean {
            if (ticket != generation) return false
            reconcile(current())
            return ticket == generation
        }
        try {
            // The client has no cookie jar: a concurrent login cannot replace the credential.
            val response = send(scope.actor.cookie, LessonTextRetryRequest(challenge.id, scope.attempt, draft.trim()))
            if (!stillAccepting()) return
            val outcome = when (response.outcome) {
                "accepted" -> LessonTextRetryOutcome.Accepted
                "not_checked" -> LessonTextRetryOutcome.NotChecked
                else -> null
            }
            if (outcome != null && response.feedback.isNotBlank()) {
                result = LessonTextRetryFeedback(outcome, response.feedback)
                if (outcome == LessonTextRetryOutcome.Accepted) {
                    enrollment.accept(response.transferEnrollment, scope, challenge.expiresAt)
                }
            } else {
                failed = true
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            if (!stillAccepting()) return
            when ((failure as? HttpException)?.code()) {
                400, 401, 403, 404, 405, 409, 410 -> clear()
                else -> failed = true
            }
        } finally {
            if (ticket == generation) busy = false
        }
    }
}
