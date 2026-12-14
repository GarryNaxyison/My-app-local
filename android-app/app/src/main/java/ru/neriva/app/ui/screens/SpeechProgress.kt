package ru.neriva.app.ui.screens

import ru.neriva.app.data.api.LessonResponse
import ru.neriva.app.data.api.SpeechAttempt
import ru.neriva.app.data.api.SpeechReport

internal fun LessonResponse.practiceTarget(): String? = pronunciationTarget(correctionAudioText)

// The pronunciation endpoint accepts a single line of up to 160 Unicode code points.
internal fun pronunciationTarget(text: String?): String? {
    val line = text?.trim()?.lineSequence()?.firstOrNull()?.trim()
        ?.takeIf { it.isNotEmpty() } ?: return null
    if (line.codePointCount(0, line.length) <= 160) return line
    val end = line.offsetByCodePoints(0, 160)
    val prefix = line.substring(0, end)
    if (line[end].isWhitespace()) return prefix.trimEnd()
    val boundary = prefix.indexOfLast { it.isWhitespace() }
    return if (boundary > 0) prefix.substring(0, boundary).trimEnd() else prefix
}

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
