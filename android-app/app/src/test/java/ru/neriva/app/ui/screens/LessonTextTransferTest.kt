package ru.neriva.app.ui.screens

import java.io.IOException
import java.time.Instant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.*
import org.junit.Test
import ru.neriva.app.data.api.LearningReview
import ru.neriva.app.data.api.LessonResponse
import ru.neriva.app.data.api.LessonTextRetryResponse
import ru.neriva.app.data.api.LessonTextTransferEnrollmentResponse
import ru.neriva.app.data.api.NerivaApiClient
import ru.neriva.app.data.api.lessonTextTransferCapability
import ru.neriva.app.data.repo.PhrasebookActor

class LessonTextTransferTest {
    private val now = Instant.parse("2026-12-16T12:00:00Z")
    private val expiry = now.plusSeconds(600)
    private val attempt = "a".repeat(32)
    private val origin = "mistake:" + "b".repeat(64)
    private val version = "c".repeat(64)
    private val enrollmentToken = "$attempt.${expiry.epochSecond}.${"d".repeat(64)}"
    private val actionToken = "$version.${expiry.epochSecond}.${"e".repeat(64)}"
    private val actor = PhrasebookActor("tester", "cache-key", "session=fixture-p2")
    private val p1Scope = LessonTextRetryScope(actor, "lesson", attempt, "en", "ru", 4)
    private val reviewScope = TodayTextTransferScope(actor, "en", "ru", 4)
    private val json = NerivaApiClient.json

    private fun enrollment(): String =
        """{"origin_review_id":"$origin","enrollment_proof":"$enrollmentToken","expires_at":"$expiry"}"""

    private fun action(): String =
        """{"challenge_id":"$actionToken","expires_at":"$expiry","level":"A2","instruction":"Сходили в музей в понедельник."}"""

    private fun p1Wire(): LessonResponse = json.decodeFromString(
        """{"feedback":"Practice","user":{"learning_language":"en","interface_language":"ru"},
          "text_retry":{"challenge_id":"${"f".repeat(64)}","source_lesson_attempt_id":"$attempt",
          "expires_at":"$expiry","level":"A2","instruction":"Сохраните смысл."}}""",
    )

    private fun reviewWire(extra: String = action()): LearningReview = json.decodeFromString(
        """{"id":"$origin","source":"mistake","title":"goed","status":"due","due_at":"$now","text_transfer":$extra}""",
    )

    @Test fun acceptedP1OnlyOffersProofThenExplicitOptInSendsNoPreviousText() = runBlocking {
        val captured = mutableListOf<Pair<String, String>>()
        val mime = "application/json".toMediaType()
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val request = chain.request()
            assertEquals(lessonTextTransferCapability, request.url.queryParameter("cap"))
            assertEquals(actor.cookie, request.header("Cookie"))
            val body = Buffer().also { request.body?.writeTo(it) }.readUtf8()
            captured.add(request.url.encodedPath to body)
            val reply = when (request.url.encodedPath) {
                "/api/lesson/text-retry" -> """{"outcome":"accepted","feedback":"Done","transfer_enrollment":${enrollment()}}"""
                "/api/lesson/text-transfer/enroll" -> """{"status":"scheduled","due_at":"${now.plusSeconds(86_400)}"}"""
                else -> error("Unexpected synthetic endpoint")
            }
            Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                .body(reply.toResponseBody(mime)).build()
        }.build()
        val remote = NerivaApiClient.createLessonTextRetry("https://example.invalid", client)
        val session = LessonTextRetrySession { now }
        session.offer(p1Wire(), p1Scope, p1Scope)
        session.check("Yesterday I went home.", { p1Scope }, remote::check)
        assertEquals(1, captured.size)
        assertNotNull(session.enrollment.active(p1Scope))
        assertNull(session.enrollment.scheduledAt)
        session.enrollment.enroll({ p1Scope }, remote::enrollTransfer)
        assertEquals(2, captured.size)
        assertEquals("/api/lesson/text-transfer/enroll", captured.last().first)
        val posted = json.parseToJsonElement(captured.last().second)
        val expected = json.parseToJsonElement(
            """{"origin_review_id":"$origin","enrollment_proof":"$enrollmentToken"}""",
        )
        assertEquals(expected, posted)
        assertEquals(now.plusSeconds(86_400), session.enrollment.scheduledAt)
        assertNull(session.enrollment.active(p1Scope))
    }

    @Test fun oldMalformedOrUncheckedP1NeverOffersEnrollment() = runBlocking {
        val session = LessonTextRetrySession { now }
        session.offer(p1Wire(), p1Scope, p1Scope)
        for (wire in listOf(
            """{"outcome":"accepted","feedback":"Done"}""",
            """{"outcome":"accepted","feedback":"Done","transfer_enrollment":17}""",
            """{"outcome":"not_checked","feedback":"Compare","transfer_enrollment":${enrollment()}}""",
            """{"outcome":"accepted","feedback":"Done","transfer_enrollment":${enrollment().replace(attempt, "0".repeat(32))}}""",
        )) {
            session.check("Yesterday I went home.", { p1Scope }) { _, _ -> json.decodeFromString<LessonTextRetryResponse>(wire) }
            assertNull(session.enrollment.active(p1Scope))
        }
    }

    @Test fun lateEnrolmentRestoresNeitherProofNorResultAfterSameCookieRelogin() = runBlocking {
        val session = LessonTextRetrySession { now }
        var current = p1Scope
        val started = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        session.offer(p1Wire(), current, current)
        session.check("Yesterday I went home.", { current }) { _, _ ->
            json.decodeFromString<LessonTextRetryResponse>("""{"outcome":"accepted","feedback":"Done","transfer_enrollment":${enrollment()}}""")
        }
        val pending = launch {
            session.enrollment.enroll({ current }) { _, _ ->
                started.complete(Unit)
                release.await()
                LessonTextTransferEnrollmentResponse("scheduled", now.plusSeconds(86_400).toString())
            }
        }
        started.await()
        current = p1Scope.copy(actor = PhrasebookActor(actor.owner, actor.cacheOwner, actor.cookie))
        session.reconcile(current)
        release.complete(Unit)
        pending.join()
        assertNull(session.enrollment.active(current))
        assertNull(session.enrollment.scheduledAt)
    }

    @Test fun todayUsesOnlyAnExistingDueMistakeAndSendsExactScopedCheck() = runBlocking {
        val item = reviewWire()
        val context = checkNotNull(todayTextTransferContext(item, reviewScope, now))
        assertNull(todayTextTransferContext(item.copy(source = "ai_tutor"), reviewScope, now))
        assertNull(todayTextTransferContext(item.copy(status = "upcoming"), reviewScope, now))
        assertNull(todayTextTransferContext(item.copy(textTransfer = null), reviewScope, now))
        assertNull(todayTextTransferContext(item, reviewScope, expiry))
        assertNull(todayTextTransferContext(item, reviewScope.copy(learningLanguage = "de"), now))
        val calls = mutableListOf<String>()
        val mime = "application/json".toMediaType()
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val req = chain.request()
            assertEquals(actor.cookie, req.header("Cookie"))
            assertEquals(lessonTextTransferCapability, req.url.queryParameter("cap"))
            calls.add(req.method + " " + req.url.encodedPath)
            val result = when (req.url.encodedPath) {
                "/api/learning-reviews" -> """{"items":[{"id":"$origin","status":"due","source":"mistake",
                  "due_at":"$now","text_transfer":${action()}}]}"""
                "/api/lesson/text-transfer/check" -> {
                    val body = Buffer().also { req.body?.writeTo(it) }.readUtf8()
                    assertEquals(
                        json.parseToJsonElement("""{"origin_review_id":"$origin","challenge_id":"$actionToken","text":"I went to the museum on Monday."}"""),
                        json.parseToJsonElement(body),
                    )
                    """{"outcome":"accepted","feedback":"Kept the meaning"}"""
                }
                else -> error("Unexpected synthetic endpoint")
            }
            Response.Builder().request(req).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                .body(result.toResponseBody(mime)).build()
        }.build()
        val remote = NerivaApiClient.createLessonTextRetry("https://example.invalid", client)
        val fetched = remote.transferReviews(actor.cookie, lessonTextTransferCapability).items.single()
        assertEquals(context, todayTextTransferContext(fetched, reviewScope, now))
        val local = TodayTextTransferSession(context) { now }
        local.open(context)
        local.edit("I went to the museum on Monday.")
        assertEquals(listOf("GET /api/learning-reviews"), calls)
        local.check({ context }, remote::checkTransfer)
        assertEquals(listOf("GET /api/learning-reviews", "POST /api/lesson/text-transfer/check"), calls)
        assertEquals(LessonTextRetryOutcome.Accepted, local.result?.outcome)
    }

    @Test fun failedTodayCheckKeepsTheLiveDraftAndDoesNotCallAnUnknownVariantWrong() = runBlocking {
        val context = checkNotNull(todayTextTransferContext(reviewWire(), reviewScope, now))
        val session = TodayTextTransferSession(context) { now }
        session.open(context)
        session.edit("I paid a visit to the museum on Monday.")
        session.check({ context }) { _, _ -> throw IOException("offline") }
        assertTrue(session.failed)
        assertTrue(session.draft.contains("paid a visit"))
        assertNull(session.result)
        session.check({ context }) { _, request ->
            assertEquals("I paid a visit to the museum on Monday.", request.text)
            LessonTextRetryResponse("not_checked", "Compare with the example.")
        }
        assertEquals(LessonTextRetryOutcome.NotChecked, session.result?.outcome)
        assertFalse(session.failed)
        assertTrue(session.draft.contains("paid a visit"))
    }


    @Test fun failedEnrollmentCanRetryTheSameStillValidProof() = runBlocking {
        val session = LessonTextRetrySession { now }
        session.offer(p1Wire(), p1Scope, p1Scope)
        session.check("Yesterday I went home.", { p1Scope }) { _, _ ->
            json.decodeFromString<LessonTextRetryResponse>("""{"outcome":"accepted","feedback":"Done","transfer_enrollment":${enrollment()}}""")
        }
        session.enrollment.enroll({ p1Scope }) { _, _ -> throw IOException("offline") }
        assertTrue(session.enrollment.failed)
        assertEquals(enrollmentToken, session.enrollment.active(p1Scope)?.enrollmentProof)
        assertNull(session.enrollment.scheduledAt)
        session.enrollment.enroll({ p1Scope }) { credential, request ->
            assertEquals(actor.cookie, credential)
            assertEquals(enrollmentToken, request.enrollmentProof)
            assertEquals(origin, request.originReviewId)
            LessonTextTransferEnrollmentResponse("scheduled", now.plusSeconds(86_400).toString())
        }
        assertEquals(now.plusSeconds(86_400), session.enrollment.scheduledAt)
        assertFalse(session.enrollment.failed)
    }

    @Test fun supersededOrExpiredTodayAttemptClearsDraftAndBlocksResubmission() = runBlocking {
        val context = checkNotNull(todayTextTransferContext(reviewWire(), reviewScope, now))
        for (superseded in listOf(true, false)) {
            var clock = now
            val session = TodayTextTransferSession(context) { clock }
            session.open(context)
            session.edit("I went to the museum on Monday.")
            session.check({ context }) { _, _ ->
                if (superseded) {
                    throw retrofit2.HttpException(retrofit2.Response.error<LessonTextRetryResponse>(
                        409, "{}".toResponseBody("application/json".toMediaType()),
                    ))
                }
                clock = expiry
                LessonTextRetryResponse("accepted", "Late success")
            }
            assertTrue(session.unavailable)
            assertTrue(session.opened)
            assertEquals("", session.draft)
            assertNull(session.result)
            session.check({ context }) { _, _ -> error("Superseded or expired action must not be reused") }
        }
    }

    @Test fun lateTodayReplyCannotCrossAuthLocaleVersionOrDispose() = runBlocking {
        val context = checkNotNull(todayTextTransferContext(reviewWire(), reviewScope, now))
        for (change in listOf(
            context.copy(scope = reviewScope.copy(actor = PhrasebookActor(actor.owner, actor.cacheOwner, actor.cookie))),
            context.copy(scope = reviewScope.copy(languageGeneration = 5)),
            context.copy(action = context.action.copy(challengeId = actionToken.replace(version, "1".repeat(64)))),
            null,
        )) {
            var current: TodayTextTransferContext? = context
            val session = TodayTextTransferSession(context) { now }
            session.open(context)
            session.edit("I went to the museum on Monday.")
            val started = CompletableDeferred<Unit>()
            val release = CompletableDeferred<Unit>()
            val running = launch {
                session.check({ current }) { _, _ ->
                    started.complete(Unit)
                    release.await()
                    LessonTextRetryResponse("accepted", "Stale")
                }
            }
            started.await()
            current = change
            if (change == null) session.dispose()
            release.complete(Unit)
            running.join()
            assertNull(session.result)
            assertFalse(session.opened)
            assertEquals("", session.draft)
        }
    }
}
