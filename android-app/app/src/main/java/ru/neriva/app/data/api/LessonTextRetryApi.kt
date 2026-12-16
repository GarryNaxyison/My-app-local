package ru.neriva.app.data.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import retrofit2.http.GET
import retrofit2.http.Query
import retrofit2.http.Body
import retrofit2.http.Header
import retrofit2.http.POST

/** Unlike the ordinary completion, this check has no lesson or reward effects. */
internal interface LessonTextRetryApi {
    @POST("api/lesson/text-retry?cap=$lessonTextTransferCapability")
    suspend fun check(@Header("Cookie") cookie: String, @Body request: LessonTextRetryRequest): LessonTextRetryResponse

    @POST("api/lesson/text-transfer/enroll?cap=$lessonTextTransferCapability")
    suspend fun enrollTransfer(@Header("Cookie") cookie: String, @Body request: LessonTextTransferEnrollmentRequest): LessonTextTransferEnrollmentResponse

    @GET("api/learning-reviews")
    suspend fun transferReviews(@Header("Cookie") cookie: String, @Query("cap") capability: String?): LearningReviews

    @POST("api/lesson/text-transfer/check?cap=$lessonTextTransferCapability")
    suspend fun checkTransfer(@Header("Cookie") cookie: String, @Body request: LessonTextTransferCheckRequest): LessonTextRetryResponse
}

internal const val lessonTextTransferCapability = "lesson-text-transfer-v1"

@Serializable
internal data class LessonTextRetryRequest(
    @SerialName("challenge_id") val challengeId: String,
    @SerialName("source_lesson_attempt_id") val sourceLessonAttemptId: String,
    val text: String,
)

@Serializable
internal data class LessonTextRetryResponse(
    val outcome: String,
    val feedback: String,
    @SerialName("transfer_enrollment") val transferEnrollment: JsonElement? = null,
)

@Serializable
internal data class LessonTextTransferEnrollmentRequest(
    @SerialName("origin_review_id") val originReviewId: String,
    @SerialName("enrollment_proof") val enrollmentProof: String,
)

@Serializable
internal data class LessonTextTransferEnrollmentResponse(
    val status: String,
    @SerialName("due_at") val dueAt: String,
)

@Serializable
internal data class LessonTextTransferCheckRequest(
    @SerialName("origin_review_id") val originReviewId: String,
    @SerialName("challenge_id") val challengeId: String,
    val text: String,
)
