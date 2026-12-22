package ru.neriva.app.data.api

import com.jakewharton.retrofit2.converter.kotlinx.serialization.asConverterFactory
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Test
import retrofit2.Retrofit
import ru.neriva.app.data.repo.StudyAttempt
import ru.neriva.app.data.repo.StudyBatch
import ru.neriva.app.data.repo.MistakesRepository
import ru.neriva.app.data.repo.TutorRepository
import ru.neriva.app.data.repo.SessionRepository

class ReviewRequestsTest {
    private val requests = mutableListOf<String>()
    private val studyCookies = mutableListOf<String?>()
    private val lessonAttempts = mutableListOf<String?>()
    private val jsonType = "application/json".toMediaType()
    private val client = OkHttpClient.Builder().addInterceptor { chain ->
        val request = chain.request()
        val buffer = Buffer()
        request.body?.writeTo(buffer)
        requests.add("${request.method} ${request.url.encodedPath} ${request.url.query ?: buffer.readUtf8()}")
        if (request.url.encodedPath == "/api/lesson/answer") lessonAttempts.add(request.header("X-Neriva-Lesson-Attempt"))
        if (request.url.encodedPath in setOf("/api/android/lesson-events", "/api/android/travel-events", "/api/offline-reviews")) {
            studyCookies.add(request.header("Cookie"))
        }
        val response = when (request.url.encodedPath) {
            "/api/lesson/start" -> """{"lesson":"Task","lesson_attempt_id":"1234567890abcdef1234567890abcdef"}"""
            "/api/phrasebook/suggestion" -> """{"items":[{"id":"kept","phrase":"Ready?","note":"Mine"}]}"""
            "/api/practice/text-questions" -> """{"scenario":"Meet a friend","questions":["When?","Where?"],"words":[]}"""
            "/api/lesson/answer" -> """{"feedback":"Good","transcript":"Hello","from_voice":true,"correction_audio_text":"Read this"}"""
            "/api/practice" -> """{"reply":"Checked","transcript":"Hi","correction_audio_text":"Hello!","question_audio_text":"Ready?"}"""
            "/api/tools/voice-text" -> """{"transcript":"Hi","translation":"Привет"}"""
            "/api/pronunciation/start", "/api/shadowing/start",
            "/api/pronunciation/check", "/api/shadowing/answer" -> """{"target":"Read this"}"""
            "/api/android/lesson-events", "/api/android/travel-events" -> """{"stored":true}"""
            "/api/offline-reviews" -> """{"accepted":1}"""
            "/api/progress" -> """{"user":{"xp":127}}"""
            "/api/mistakes/transfer" -> """{"completed_last_7_days":4}"""
            else -> "{}"
        }
        Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(200).message("OK")
            .body(response.toResponseBody(jsonType)).build()
    }.build()
    private companion object {
        val wireJson = Json { encodeDefaults = true }
    }

    private val api = Retrofit.Builder().baseUrl("https://example.invalid/").client(client)
        .addConverterFactory(wireJson.asConverterFactory(jsonType))
        .build().create(NerivaApi::class.java)

    private val scoped = NerivaApiClient.createPhrasebook("https://example.invalid/", client)

    @Test fun catalogSendsTopicCodeWithoutTripOrDialogue() = runBlocking {
        val event = ru.neriva.app.data.repo.StudyEvent("id", "", "roleplay_selected", "one", "doctor")
        assertEquals(true, scoped.sendStudyEvent("session=owner-fixture", event))
        assertEquals("""POST /api/android/travel-events {"id":"id","attempt_id":"","stage":"roleplay_selected","owner":"one","format":"doctor"}""", requests.single())
    }

    @Test fun lessonTelemetryIsSeparateFromTheLearnerAnswer() = runBlocking {
        val event = ru.neriva.app.data.repo.StudyEvent("id", "attempt", "answer_checked", "one", "text")
        assertEquals(true, scoped.sendStudyEvent("session=owner-fixture", event))
        assertEquals("""POST /api/android/lesson-events {"id":"id","attempt_id":"attempt","stage":"answer_checked","owner":"one","format":"text"}""", requests.single())
    }

    @Test fun tripUsesDedicatedAndroidEndpoint() = runBlocking {
        val event = ru.neriva.app.data.repo.StudyEvent("id", "attempt", "travel_scene", "one")
        assertEquals(true, scoped.sendStudyEvent("session=owner-fixture", event))
        assertEquals("""POST /api/android/travel-events {"id":"id","attempt_id":"attempt","stage":"travel_scene","owner":"one"}""", requests.single())
    }

    @Test fun offlineReviewSendsOnlyIdentifiersAndGrade() = runBlocking {
        val batch = StudyBatch("one", listOf(StudyAttempt("attempt", "digest", false)))
        assertEquals(1, scoped.syncStudy("session=owner-fixture", batch).accepted)
        assertEquals(listOf("session=owner-fixture"), studyCookies)
        assertEquals("""POST /api/offline-reviews {"owner":"one","attempts":[{"id":"attempt","card_id":"digest","remembered":false}]}""", requests.single())
    }

    @Test fun passageAndAnswerUseSeparateEndpoints() = runBlocking {
        val repo = ru.neriva.app.data.repo.PracticeRepository(api)
        val tasks = repo.preparePassage("  At nine.  ")
        assertEquals("Meet a friend", tasks.scenario)
        assertEquals("Checked", repo.send("At the station").message)
        assertEquals(listOf(
            """POST /api/practice/text-questions {"text":"At nine."}""",
            """POST /api/practice {"text":"At the station","session_id":null,"action":null}""",
        ), requests)
    }

    @Test fun practisingBothChatTargetsDoesNotResendTheMessage() = runBlocking {
        val repo = ru.neriva.app.data.repo.PracticeRepository(api)
        val chat = ru.neriva.app.ui.screens.PracticeChatState()
        chat.input.value = "Original"
        chat.sendText { repo.send(message = it) }
        chat.input.value = "Next draft"
        val reply = chat.messages.value.last()
        val file = java.io.File.createTempFile("voice-", ".wav")
        try {
            file.writeText("RIFFdata")
            repo.checkSpeech(file, requireNotNull(reply.modelPhrase), false)
            repo.checkSpeech(file, requireNotNull(reply.question), false)
            assertEquals(3, requests.size)
            check(requests.first().startsWith("POST /api/practice "))
            check(requests.drop(1).all { it.startsWith("POST /api/pronunciation/check ") && !it.contains("Original") })
            check(requests[1].contains("Hello!") && requests[2].contains("Ready?"))
            assertEquals("Next draft", chat.input.value)
            assertEquals(2, chat.messages.value.size)
        } finally {
            file.delete()
        }
    }

    @Test fun saveSuggestionOnlySendsTheSelectedPhraseAndSource() = runBlocking {
        val response = api.saveSuggestion(PhraseSuggestion("Ready?", "practice"))
        assertEquals("Mine", response.items?.single()?.note)
        assertEquals("""POST /api/phrasebook/suggestion {"phrase":"Ready?","source":"practice"}""", requests.single())
    }

    @Test fun voicePracticeAndToolSendOnlyTheRecording() = runBlocking {
        val file = java.io.File.createTempFile("private", ".wav")
        try {
            file.writeText("RIFFdata")
            val chat = ru.neriva.app.data.repo.PracticeRepository(api).sendVoice(file)
            val tool = ru.neriva.app.data.repo.ToolsRepository(api).voiceToTextFile(file)
            assertEquals("Hi", chat.transcript)
            assertEquals("Hello!", chat.correctionAudioText)
            assertEquals("Ready?", chat.questionAudioText)
            assertEquals("Привет", tool.translation)
            assertEquals(2, requests.size)
            check(requests.first().startsWith("POST /api/practice "))
            check(requests.last().startsWith("POST /api/tools/voice-text "))
            for (request in requests) {
                check(request.contains("name=\"voice\"") && request.contains("audio/wav"))
                check(request.contains("RIFFdata") && !request.contains(file.name))
                check(!request.contains("name=\"text\""))
            }
        } finally {
            file.delete()
        }
    }

    @Test fun voiceToolShowsTranscriptAndTranslation() {
        val response = Json.decodeFromString<VoiceTextResponse>(
            """{"transcript":"Hi","translation":"Hello","user":{"voice_today":3,"voice_limit":4}}"""
        )
        assertEquals("Hi", response.transcript)
        assertEquals("Hello", response.translation)
        assertEquals(1, response.user?.remaining)
    }

    @Test fun newPhrasesAndModelAudioUseServerFields() = runBlocking {
        val repo = ru.neriva.app.data.repo.PracticeRepository(api)
        assertEquals("Read this", repo.startSpeech("Last phrase", false).target)
        assertEquals("Read this", repo.startSpeech("Last phrase", true).target)
        api.speechSample(mapOf("text" to "this", "target_language" to "en")).close()
        assertEquals(listOf(
            """POST /api/pronunciation/start {"previous":"Last phrase"}""",
            """POST /api/shadowing/start {"previous":"Last phrase"}""",
            """POST /api/tools/translator-speech {"text":"this","target_language":"en"}""",
        ), requests)
    }

    @Test fun correctionRetryUsesPronunciationWithoutStartingAnotherTask() = runBlocking {
        val repo = ru.neriva.app.data.repo.PracticeRepository(api)
        val result = repo.answerLesson("Read that")
        val target = requireNotNull(result.correctionAudioText)
        assertEquals("Read this", target)
        val file = java.io.File.createTempFile("voice-", ".wav")
        try {
            file.writeText("RIFFdata")
            repo.checkSpeech(file, target, false)
            assertEquals(2, requests.size)
            check(requests.last().startsWith("POST /api/pronunciation/check "))
            check(requests.last().contains("Read this") && !requests.last().contains("Read that"))
        } finally {
            file.delete()
        }
    }

    @Test fun ordinaryLessonRetriesUseTheServerAttemptForTextAndVoice() = runBlocking {
        val repo = ru.neriva.app.data.repo.PracticeRepository(api)
        val attempt = requireNotNull(repo.startLesson().lessonAttemptId)
        val file = java.io.File.createTempFile("voice-fixture", ".wav")
        try {
            file.writeText("RIFFfixture")
            repo.answerLesson("Example", attempt)
            repo.answerLesson(file, attempt)
            repo.answerLesson(file, attempt)
            repo.answerLesson("Legacy client")
            assertEquals(listOf(attempt, attempt, attempt, null), lessonAttempts)
        } finally {
            file.delete()
        }
    }

    @Test fun lessonRecordingDoesNotUploadTextOrLocalFileName() = runBlocking {
        val file = java.io.File.createTempFile("private", ".wav")
        try {
            file.writeText("RIFFdata")
            val repo = ru.neriva.app.data.repo.PracticeRepository(api)
            val result = repo.answerLesson(file)
            assertEquals("Hello", result.transcript)
            assertEquals("Good", result.feedback)
            val body = requests.single()
            check(body.startsWith("POST /api/lesson/answer "))
            check(body.contains("name=\"voice\"") && body.contains("audio/wav") && body.contains("RIFFdata"))
            check(!body.contains(file.name) && !body.contains("name=\"text\""))
            repo.answerLesson("Hi")
            assertEquals("""POST /api/lesson/answer {"text":"Hi"}""", requests.last())
        } finally {
            file.delete()
        }
    }

    @Test fun voiceRequestsIncludeTargetAndBinaryAudio() = runBlocking {
        val repo = ru.neriva.app.data.repo.PracticeRepository(api)
        val file = java.io.File.createTempFile("example", ".wav")
        try {
            file.writeText("RIFFdata")
            repo.checkSpeech(file, "Read this", false)
            repo.checkSpeech(file, "Read this", true)
            assertEquals(2, requests.size)
            for (body in requests) {
                org.junit.Assert.assertTrue(body.contains("name=\"target\"") && body.contains("Read this"))
                org.junit.Assert.assertTrue(body.contains("name=\"voice\"") && body.contains("RIFFdata"))
                org.junit.Assert.assertFalse(body.contains("name=\"text\""))
            }
        } finally { file.delete() }
    }

    @Test fun rotationRestoresSessionInsteadOfRestartingReview() = runBlocking {
        val repo = TutorRepository(api)
        repo.openLesson(null, "lesson-2")
        repo.openLesson("session-8", "lesson-2")
        assertEquals(listOf(
            """POST /api/ai-tutor/restart {"lesson_id":"lesson-2"}""",
            "GET /api/ai-tutor/session session_id=session-8",
        ), requests)
    }

    @Test fun readsProgressAndWeeklyCountFromSeparateEndpoints() = runBlocking {
        val repo = SessionRepository(api)
        assertEquals(127, repo.getProgress().xp)
        assertEquals(4, repo.getTransferProgress().recent)
        assertEquals(listOf("GET /api/progress ", "GET /api/mistakes/transfer "), requests)
    }

    @Test fun progressUsesNestedServerMetrics() {
        val payload = """{"user":{"xp":127,"xp_level":3,"learned_words":8,"lesson_count":14,"premium":true}}"""
        val progress = Json.decodeFromString<ProgressEnvelope>(payload).user
        assertEquals(127, progress.xp)
        assertEquals(3, progress.xpLevel)
        assertEquals(8, progress.learnedWords)
        assertEquals(14, progress.lessonCount)
        assertEquals(true, progress.premium)
        assertEquals(4, Json.decodeFromString<TransferProgress>("""{"completed_last_7_days":4}""").recent)
    }

    @Test(expected = kotlinx.serialization.SerializationException::class)
    fun missingUserIsNotZeroProgress() {
        Json.decodeFromString<ProgressEnvelope>("{}")
    }

    @Test fun transferSendsOnlyTheReviewId() = runBlocking {
        val repo = MistakesRepository(api)
        repo.finishTransfer("mistake:abc")
        assertEquals(listOf("""POST /api/mistakes/transfer {"review_id":"mistake:abc"}"""), requests)
    }

    @Test fun mistakeSelectionSurvivesUntilAnswer() = runBlocking {
        val repo = MistakesRepository(api)
        repo.startPractice("mistake:abc")
        repo.answerPractice("hi", "mistake:abc")
        repo.answerPractice("ok")
        assertEquals(listOf(
            """POST /api/mistakes/practice/start {"review_id":"mistake:abc"}""",
            """POST /api/mistakes/practice/answer {"text":"hi","review_id":"mistake:abc"}""",
            """POST /api/mistakes/practice/answer {"text":"ok"}""",
        ), requests)
    }
}
