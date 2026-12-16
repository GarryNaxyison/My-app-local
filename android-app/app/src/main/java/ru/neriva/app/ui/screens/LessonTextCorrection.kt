package ru.neriva.app.ui.screens

import ru.neriva.app.data.api.LessonCorrectionEntry

internal data class LessonTextCorrection(val original: String, val example: String, val reason: String?) {
    companion object {
        private val whitespace = Regex("\\s+")
        private const val WORD = "\\p{L}\\p{M}\\p{N}"

        fun find(answer: String, mistakes: List<LessonCorrectionEntry>?): LessonTextCorrection? {
            val source = answer.trim().replace(whitespace, " ")
            return mistakes.orEmpty().firstNotNullOfOrNull { entry ->
                val wrong = entry.word?.trim()?.replace(whitespace, " ")
                    ?.takeIf { it.any(Char::isLetterOrDigit) } ?: return@firstNotNullOfOrNull null
                val example = entry.correction?.trim()?.takeIf { it.any(Char::isLetterOrDigit) }
                    ?: return@firstNotNullOfOrNull null
                val normalizedExample = example.replace(whitespace, " ")
                if (wrong == normalizedExample) return@firstNotNullOfOrNull null

                // Case-only corrections must match the actual case the learner wrote.
                val options = if (wrong.equals(normalizedExample, ignoreCase = true)) emptySet()
                    else setOf(RegexOption.IGNORE_CASE)
                val span = Regex("(?<![$WORD])" + Regex.escape(wrong) + "(?![$WORD])", options)
                    .find(source)?.value ?: return@firstNotNullOfOrNull null
                LessonTextCorrection(span, example, entry.explanation?.trim()?.takeIf(String::isNotEmpty))
            }
        }
    }
}

// Pure same-screen draft: no check, grade, reward, receipt, or effect to dispatch.
internal data class LessonTextPractice(val isOpen: Boolean = false, val draft: String? = null) {
    fun open(answer: String) = copy(isOpen = true, draft = draft ?: answer)
    fun close() = copy(isOpen = false)
    fun edit(value: String) = if (isOpen) copy(draft = value) else this
    fun save(): List<String> = listOfNotNull(if (isOpen) "1" else "0", draft)

    companion object {
        fun restore(saved: List<String>): LessonTextPractice {
            val draft = saved.getOrNull(1)
            return LessonTextPractice(saved.firstOrNull() == "1" && draft != null, draft)
        }
    }
}
