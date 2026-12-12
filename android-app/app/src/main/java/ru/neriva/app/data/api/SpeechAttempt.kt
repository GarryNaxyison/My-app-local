package ru.neriva.app.data.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class SpeechAttempt(
    val target: String,
    val transcript: String? = null,
    val pronunciation: SpeechReport? = null,
    val user: SpeechProfile? = null,
    val feedback: String? = null,
    val score: Int? = null,
    @SerialName("bonus_xp") val bonusXp: Int = 0,
)

@Serializable
data class SpeechBudget(val user: SpeechProfile)

@Serializable
data class SpeechProfile(
    @SerialName("voice_limit") val limit: Int? = null,
    @SerialName("voice_today") val used: Int? = null,
    @SerialName("learning_language") val language: String? = null,
    val premium: Boolean? = null,
) {
    val canRecord get() = premium != false && remaining != 0
    fun afterSample() = copy(used = used?.plus(1))
    val remaining: Int? get() = if (limit == null || used == null) null else (limit - used).coerceAtLeast(0)
}

@Serializable
data class SpeechIssue(
    val word: String = "",
    @SerialName("expected_sound") val expected: String? = null,
    @SerialName("heard_sound") val heard: String? = null,
    val tip: String? = null,
)

@Serializable
data class SpeechReport(
    val score: Int,
    val feedback: String? = null,
    val tips: List<String> = emptyList(),
    @SerialName("phoneme_issues") val sounds: List<SpeechIssue> = emptyList(),
    @SerialName("problem_words") val words: List<SpeechIssue> = emptyList(),
    @SerialName("average_confidence") val confidence: Double? = null,
    @SerialName("confidence_source") val source: String? = null,
) {
    val uncertain get() = source == "logprobs" && confidence != null && confidence >= 0 && confidence < 0.45
    val focus get() = (sounds + words).firstOrNull { it.word.isNotBlank() }
}
