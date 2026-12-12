package ru.neriva.app.ui.screens

import ru.neriva.app.data.api.SpeechAttempt
import ru.neriva.app.data.api.SpeechReport

internal data class SpeechProgress(
    val target: String,
    val report: SpeechReport? = null,
    val transcript: String? = null,
    val retry: Boolean = false,
    val delta: Int? = null,
    val bonusXp: Int = 0,
    private val previous: Int? = null,
) {
    fun accept(result: SpeechAttempt): SpeechProgress {
        val last = previous.takeIf { result.target == target }
        val assessment = result.pronunciation ?: result.score?.let { SpeechReport(it, result.feedback) }
        require(assessment != null && assessment.score in 0..100)
        if (assessment.uncertain) return SpeechProgress(result.target, retry = true, previous = last)
        return SpeechProgress(
            target = result.target,
            report = assessment,
            transcript = result.transcript,
            delta = last?.let { assessment.score - it },
            previous = assessment.score,
            bonusXp = result.bonusXp,
        )
    }
}
