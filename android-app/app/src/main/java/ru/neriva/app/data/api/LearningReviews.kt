package ru.neriva.app.data.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class LearningReviews(val items: List<LearningReview> = emptyList())

@Serializable
data class LearningReview(
    val id: String = "",
    val source: String = "",
    @SerialName("lesson_id") val lessonId: String = "",
    val title: String = "",
    @SerialName("due_at") val dueAt: String = "",
    val status: String = "",
    @SerialName("text_transfer") val textTransfer: kotlinx.serialization.json.JsonElement? = null,
)

@Serializable
@OptIn(kotlinx.serialization.ExperimentalSerializationApi::class)
data class MistakeAnswer(
    val text: String,
    @kotlinx.serialization.EncodeDefault(kotlinx.serialization.EncodeDefault.Mode.NEVER)
    @SerialName("review_id") val reviewId: String? = null,
)
