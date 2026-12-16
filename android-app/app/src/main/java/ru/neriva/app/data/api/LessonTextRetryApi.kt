package ru.neriva.app.data.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import retrofit2.http.Body
import retrofit2.http.Header
import retrofit2.http.POST

/** Unlike the ordinary completion, this check has no lesson or reward effects. */
internal interface LessonTextRetryApi {
    @POST("api/lesson/text-retry")
    suspend fun check(@Header("Cookie") cookie: String, @Body request: LessonTextRetryRequest): LessonTextRetryResponse
}

@Serializable
internal data class LessonTextRetryRequest(
    @SerialName("challenge_id") val challengeId: String,
    @SerialName("source_lesson_attempt_id") val sourceLessonAttemptId: String,
    val text: String,
)

@Serializable
internal data class LessonTextRetryResponse(val outcome: String, val feedback: String)
