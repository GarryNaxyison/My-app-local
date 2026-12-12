package ru.neriva.app.ui.screens

import ru.neriva.app.R
import ru.neriva.app.data.api.MistakePracticeResponse

internal enum class TransferTask(val prompt: Int, val hint: Int, val example: String, vararg variants: String) {
    STATION(R.string.transfer_station, R.string.transfer_walk_hint, "I walked to the station yesterday.",
        "yesterday i walked to the station", "i walked yesterday to the station"),
    PARK(R.string.transfer_park, R.string.transfer_walk_hint, "I walked to the park yesterday.",
        "yesterday i walked to the park", "i walked yesterday to the park"),
    READS(R.string.transfer_reads, R.string.transfer_reads_hint, "She reads books every evening.",
        "every evening she reads books", "she reads books each evening"),
    APPLE(R.string.transfer_apple, R.string.transfer_article_hint, "I need an apple.",
        "i'll need an apple", "i will need an apple"),
    UMBRELLA(R.string.transfer_umbrella, R.string.transfer_article_hint, "I need an umbrella.",
        "i'll need an umbrella", "i will need an umbrella"),
    OUTSIDE(R.string.transfer_outside, R.string.transfer_are_hint, "They are outside.",
        "they're outside", "they are outside now", "they're outside now"),
    READY(R.string.transfer_ready, R.string.transfer_are_hint, "We are ready.",
        "we're ready", "we are all ready", "we're all ready"),
    TEXT(R.string.transfer_text, R.string.transfer_did_hint, "I didn’t text Leo yesterday.",
        "i did not text leo yesterday", "yesterday i didn't text leo", "yesterday i did not text leo"),
    CALL(R.string.transfer_call, R.string.transfer_did_hint, "I didn’t call Mia yesterday.",
        "i did not call mia yesterday", "yesterday i didn't call mia", "yesterday i did not call mia");

    private val accepted = setOf(normalizeTransfer(example), *variants)
    fun accepts(answer: String) = normalizeTransfer(answer) in accepted
}

private fun normalizeTransfer(value: String) = value.trim().lowercase()
    .replace('’', '\'').replace('‘', '\'').replace(',', ' ')
    .trimEnd('.', '!', '?').trim().replace(Regex("\\s+"), " ")

private val baseForms = mapOf("went" to "go", "saw" to "see", "called" to "call", "bought" to "buy",
    "ate" to "eat", "had" to "have", "made" to "make", "took" to "take")

internal fun MistakePracticeResponse.transferTask(): TransferTask? {
    if (!correct || mistake?.reviewId.isNullOrBlank()) return null
    return transferFor(mistake?.word.orEmpty(), mistake?.correction.orEmpty(), user?.language.orEmpty())
}

internal fun transferFor(original: String, correction: String, language: String): TransferTask? {
    if (language != "en" || original.isBlank() || correction.isBlank()) return null
    val before = normalizeTransfer(original).split(' ')
    val after = normalizeTransfer(correction).split(' ')
    if (before.take(2) == listOf("i", "go") && after.take(2) == listOf("i", "went"))
        return if ("station" in after) TransferTask.PARK else TransferTask.STATION
    if (before.take(2) == listOf("she", "go") && after.take(2) == listOf("she", "goes"))
        return TransferTask.READS
    if (after.size == before.size + 1) {
        val added = after.indices.firstOrNull { after[it] != before.getOrNull(it) }
        if (added != null && added < after.lastIndex && after[added] in listOf("a", "an") &&
            after.filterIndexed { i, _ -> i != added } == before)
            return if ("umbrella" in after) TransferTask.APPLE else TransferTask.UMBRELLA
    }
    if (before.first() in listOf("we", "they", "you") && before.getOrNull(1) == "is" &&
        after == before.toMutableList().apply { this[1] = "are" })
        return if ("ready" in after) TransferTask.OUTSIDE else TransferTask.READY

    fun negative(words: List<String>) = words.joinToString(" ").replace(" did not ", " didn't ").split(' ')
    val phrase = negative(before)
    if (phrase.first() !in listOf("i", "you", "he", "she", "we", "they") || phrase.getOrNull(1) != "didn't") return null
    val base = baseForms[phrase.getOrNull(2)] ?: return null
    if (negative(after) != phrase.toMutableList().apply { this[2] = base }) return null
    return if (after.windowed(2).contains(listOf("call", "mia"))) TransferTask.TEXT else TransferTask.CALL
}
