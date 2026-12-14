package ru.neriva.app.ui.screens

import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import ru.neriva.app.data.api.PassageResponse
import ru.neriva.app.data.model.VocabularyItem

internal const val PassageLimit = 1200
internal fun String.characterCount() = codePointCount(0, length)
internal fun validPassage(text: String) = text.isNotBlank() && text.characterCount() <= PassageLimit

internal data class ReadingCard(val word: String, val translation: String, val included: Boolean = true)
internal data class ReadingTasks(
    val options: List<String>,
    val fallback: Boolean,
    val cards: List<ReadingCard>,
)

internal fun readingTasks(response: PassageResponse?, fallback: List<String>): ReadingTasks {
    val questions = response?.questions.orEmpty().map { it.trim() }
    val valid = questions.size == 2 && questions.all { it.characterCount() in 1..240 } &&
        !questions.first().equals(questions.last(), ignoreCase = true)
    val scenario = response?.scenario.orEmpty().trim().takeIf { task ->
        task.characterCount() in 1..240 && questions.none { it.equals(task, ignoreCase = true) }
    }
    val cards = response?.words.orEmpty()
        .map { ReadingCard(it.word.trim(), it.translation.trim()) }
        .filter { it.word.characterCount() in 1..80 && it.translation.characterCount() in 1..180 }
        .distinctBy { it.word.lowercase() }
        .take(6)
    return ReadingTasks(if (valid) listOfNotNull(scenario) + questions else fallback, !valid, cards)
}

internal fun printableReadingCards(cards: List<ReadingCard>): List<VocabularyItem> {
    val included = cards.filter { it.included }
    if (included.size !in 1..6) return emptyList()
    val seen = mutableSetOf<String>()
    return included.map {
        val word = it.word.trim()
        val translation = it.translation.trim()
        if (word.characterCount() !in 1..80 || translation.characterCount() !in 1..180 ||
            !seen.add(word.lowercase())) return emptyList()
        VocabularyItem(word = word, translation = translation)
    }
}

internal data class ReadingState(
    val source: String = "",
    val tasks: ReadingTasks? = null,
    val task: String = "",
    val answer: String = "",
    val feedback: String = "",
    val failed: Boolean = false,
    val busy: Boolean = false,
) {
    val canPrepare: Boolean
        get() = !busy && validPassage(source) &&
            (tasks == null || (tasks.fallback && tasks.cards.isEmpty() && answer.isEmpty()))

    fun changeSource(value: String) = if (source == value) this else ReadingState(source = value)

    fun prompt(): String {
        val context = buildJsonObject {
            put("material", source.trim())
            put("question", task)
            put("answer", answer.trim())
        }
        return "Review the learner's answer in the context of this reading exercise.\n$context"
    }

    fun checked(reply: String?) = copy(
        feedback = reply.orEmpty().trim(), failed = reply.isNullOrBlank(), busy = false,
    )
}
