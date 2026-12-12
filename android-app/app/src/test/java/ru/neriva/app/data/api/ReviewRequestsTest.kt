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
import ru.neriva.app.data.repo.MistakesRepository
import ru.neriva.app.data.repo.TutorRepository

class ReviewRequestsTest {
    private val requests = mutableListOf<String>()
    private val jsonType = "application/json".toMediaType()
    private val client = OkHttpClient.Builder().addInterceptor { chain ->
        val request = chain.request()
        val buffer = Buffer()
        request.body?.writeTo(buffer)
        requests.add("${request.method} ${request.url.encodedPath} ${request.url.query ?: buffer.readUtf8()}")
        Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(200).message("OK")
            .body("{}".toResponseBody(jsonType)).build()
    }.build()
    private val api = Retrofit.Builder().baseUrl("https://example.invalid/").client(client)
        .addConverterFactory(Json { encodeDefaults = true }.asConverterFactory(jsonType))
        .build().create(NerivaApi::class.java)

    @Test fun rotationRestoresSessionInsteadOfRestartingReview() = runBlocking {
        val repo = TutorRepository(api)
        repo.openLesson(null, "lesson-2")
        repo.openLesson("session-8", "lesson-2")
        assertEquals(listOf(
            """POST /api/ai-tutor/restart {"lesson_id":"lesson-2"}""",
            "GET /api/ai-tutor/session session_id=session-8",
        ), requests)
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
