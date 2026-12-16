package ru.neriva.app.ui.screens

import java.io.IOException
import java.time.Instant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.*
import org.junit.Test
import ru.neriva.app.data.api.LessonResponse
import ru.neriva.app.data.api.LessonTextRetryResponse
import ru.neriva.app.data.api.NerivaApiClient
import ru.neriva.app.data.repo.PhrasebookAccounts
import ru.neriva.app.data.repo.PhrasebookActor

class LessonTextRetryTest {
    private val start = Instant.parse("2026-12-16T12:00:00Z")
    private val attempt = "a".repeat(32)
    private val proof = "b".repeat(64)
    private val cookie = "session=fixture-value"
    private val actor = PhrasebookActor("profile", "profile-cache", cookie)
    private val scope = LessonTextRetryScope(actor, "route", attempt, "en", "ru", 0)
    private val json = NerivaApiClient.json

    private fun completed(challenge: String = payload, voice: Boolean = false): LessonResponse =
        json.decodeFromString("""{"feedback":"Synthetic feedback","from_voice":$voice,"text_retry":$challenge,"user":{"learning_language":"en","interface_language":"ru"}}""")

    private val payload get() = """{
        "challenge_id":"$proof", "source_lesson_attempt_id":"$attempt",
        "expires_at":"2026-12-16T12:14:15Z", "level":"A2",
        "instruction":"Сохраните смысл."
    }"""

    @Test fun legacyAndMalformedChallengeKeepOrdinaryFeedback() {
        val session = LessonTextRetrySession { start }
        val legacy = json.decodeFromString<LessonResponse>("""{"feedback":"Old server"}""")
        assertEquals("Old server", legacy.feedback)
        for (response in listOf(legacy, completed("42"), completed("{}"), completed(voice = true))) {
            session.offer(response, scope, scope)
            assertNull(session.offer)
            assertNotNull(response.feedback)
        }
        session.offer(completed(), scope, scope.copy(attempt = "c".repeat(32)))
        assertNull(session.offer)
        session.offer(completed(), scope.copy(interfaceLanguage = "de"), scope.copy(interfaceLanguage = "de"))
        assertNull(session.offer)
        val differentServerLanguage = completed().copy(textRetryProfile =
            json.parseToJsonElement("""{"learning_language":"en","interface_language":"en"}"""),
        )
        session.offer(differentServerLanguage, scope, scope)
        assertNull(session.offer)
        session.offer(completed(), scope, scope)
        assertEquals("Сохраните смысл.", session.offer?.instruction)
    }

    @Test fun challengeAndProfileAreNotRetainedInTheOrdinaryLessonResult() = runBlocking {
        val completed = completed()
        assertNotNull(completed.textRetry)
        val submission = LessonSubmission()
        submission.checkAnswer { completed }
        assertEquals("Synthetic feedback", submission.result?.feedback)
        assertNull(submission.result?.textRetry)
        assertNull(submission.result?.textRetryProfile)
    }

    @Test fun explicitCheckUsesScopedEndpointWithoutAnotherLessonSubmission() = runBlocking {
        val calls = mutableListOf<String>()
        val contentType = "application/json".toMediaType()
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val req = chain.request()
            val body = Buffer().also { req.body?.writeTo(it) }.readUtf8()
            val data = Json.parseToJsonElement(body).jsonObject
            assertEquals(setOf("challenge_id", "source_lesson_attempt_id", "text"), data.keys)
            assertEquals("POST", req.method)
            assertEquals("/api/lesson/text-retry", req.url.encodedPath)
            assertEquals(cookie, req.header("Cookie"))
            assertNull(req.header("X-Neriva-Lesson-Attempt"))
            assertEquals("\"$proof\"", data["challenge_id"].toString())
            assertEquals("\"$attempt\"", data["source_lesson_attempt_id"].toString())
            assertEquals("\"Yesterday, I went home.\"", data["text"].toString())
            calls.add(req.url.encodedPath)
            Response.Builder().request(req).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                .body("""{"outcome":"accepted","feedback":"Kept the meaning."}""".toResponseBody(contentType)).build()
        }.build()
        val remote = NerivaApiClient.createLessonTextRetry("https://example.invalid", client)
        val session = LessonTextRetrySession { start }
        session.offer(completed(), scope, scope)
        assertEquals(emptyList<String>(), calls)
        session.check("Yesterday, I went home.", { scope }, remote::check)
        assertEquals(listOf("/api/lesson/text-retry"), calls)
        assertEquals(LessonTextRetryOutcome.Accepted, session.result?.outcome)
        assertEquals("Kept the meaning.", session.result?.feedback)
        assertFalse(session.busy)
    }

    @Test fun networkFailureKeepsLocalDraftAndDoesNotCallItWrong() = runBlocking {
        val session = LessonTextRetrySession { start }
        var practice = LessonTextPractice().open("I goed home yesterday.").edit("I returned home yesterday.")
        session.offer(completed(), scope, scope)
        session.check(practice.draft.orEmpty(), { scope }) { _, _ -> throw IOException("offline") }
        assertTrue(session.failed)
        assertFalse(session.busy)
        assertEquals("I returned home yesterday.", practice.draft)
        assertNotNull(session.offer)
        assertNull(session.result)
        session.check(practice.draft.orEmpty(), { scope }) { _, req ->
            assertEquals(practice.draft, req.text)
            LessonTextRetryResponse("not_checked", "Compare with the example.")
        }
        assertEquals(LessonTextRetryOutcome.NotChecked, session.result?.outcome)
        assertFalse(session.failed)
        practice = practice.close()
        assertEquals("I returned home yesterday.", practice.draft)
    }

    @Test fun sameCookieReloginDropsDelayedResultAndCannotUseOldResponse() = runBlocking {
        val accounts = PhrasebookAccounts()
        fun verified() = checkNotNull(accounts.active.value)
        suspend fun signIn() {
            accounts.activate(checkNotNull(accounts.checkToken()), actor.owner, actor.cacheOwner, actor.cookie)
        }
        signIn()
        val before = scope.copy(actor = verified())
        var current: LessonTextRetryScope? = before
        val session = LessonTextRetrySession { start }
        session.offer(completed(), before, current)
        val inFlight = CompletableDeferred<Unit>()
        val finish = CompletableDeferred<Unit>()
        val pending = launch {
            session.check("I went home yesterday.", { current }) { _, _ ->
                inFlight.complete(Unit)
                finish.await()
                LessonTextRetryResponse("accepted", "Stale result")
            }
        }
        inFlight.await()
        val logout = checkNotNull(accounts.beginVerifiedChange(verified()) { cookie })
        accounts.finish(logout)
        signIn()
        val newScope = before.copy(actor = verified())
        current = newScope
        assertEquals(before.actor.cookie, newScope.actor.cookie)
        assertNotSame(before.actor, newScope.actor)
        finish.complete(Unit)
        pending.join()
        assertNull(session.result)
        assertNull(session.offer)
        session.offer(completed(), before, current)
        assertNull(session.offer)
    }

    @Test fun languageGenerationRouteExpiryAndDisposalClearThePracticeProof() = runBlocking {
        var now = start
        val session = LessonTextRetrySession { now }
        var current = scope
        fun verifyMutation(next: LessonTextRetryScope) {
            session.offer(completed(), scope, scope)
            current = next
            session.reconcile(current)
            assertNull(session.offer)
            assertNull(session.result)
        }
        verifyMutation(scope.copy(languageGeneration = 2))
        verifyMutation(scope.copy(learningLanguage = "de"))
        verifyMutation(scope.copy(interfaceLanguage = "en"))
        verifyMutation(scope.copy(lessonId = "next"))
        verifyMutation(scope.copy(attempt = "c".repeat(32)))
        verifyMutation(scope.copy(actor = PhrasebookActor("new", "new-cache", "session=fixture-other")))

        session.offer(completed(), scope, scope)
        now = Instant.parse("2026-12-16T12:14:15Z")
        session.check("I went home yesterday.", { scope }) { _, _ -> error("Expired practice must not submit") }
        assertNull(session.offer)

        now = start
        session.dispose()
        session.offer(completed(), scope, scope)
        assertNull(session.offer)
    }

    @Test fun unsupportedOrExpiredEndpointFallsBackWithoutErasingLocalDraft() = runBlocking {
        for (status in listOf(401, 404, 409)) {
            val session = LessonTextRetrySession { start }
            val practice = LessonTextPractice().open("I goed home yesterday.").edit("Yesterday I went home")
            session.offer(completed(), scope, scope)
            session.check(practice.draft.orEmpty(), { scope }) { _, _ ->
                throw retrofit2.HttpException(retrofit2.Response.error<LessonTextRetryResponse>(
                    status, "{}".toResponseBody("application/json".toMediaType()),
                ))
            }
            assertNull(session.offer)
            assertNull(session.result)
            assertEquals("Yesterday I went home", practice.draft)
        }
    }
}
