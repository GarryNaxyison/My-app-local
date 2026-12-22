package ru.neriva.app.data

import ru.neriva.app.data.model.VocabularyItem

internal data class WordCardPrintRow(val cards: List<Int>, val top: Int, val height: Int)
internal data class WordCardPrintPlan(val pages: List<List<WordCardPrintRow>>, val omitted: List<Int>)

internal data class WordCardBand(val left: Float, val right: Float) {
    val center get() = (left + right) / 2f
}

internal data class WordCardSlot(
    val left: Float, val right: Float, val front: WordCardBand, val answer: WordCardBand,
    val foldX: Float?, val textWidth: Int,
)

/** PDF coordinates are points. The same geometry is consumed by the renderer and JVM tests. */
internal object WordCardA4 {
    const val width = 595
    const val height = 842
    const val margin = 32
    const val top = 86
    const val bottom = height - margin
    const val columns = 2
    private const val gutter = 12
    private const val horizontalPadding = 9
    private const val cardWidth = (width - 2 * margin - gutter) / columns

    fun slot(column: Int, fold: Boolean): WordCardSlot {
        require(column in 0 until columns)
        val left = (margin + (cardWidth + gutter) * column).toFloat()
        val right = left + cardWidth
        val middle = (left + right) / 2f
        val front = WordCardBand(left, if (fold) middle else right)
        val answer = WordCardBand(if (fold) middle else left, right)
        return WordCardSlot(left, right, front, answer, middle.takeIf { fold },
            (front.right - front.left).toInt() - 2 * horizontalPadding)
    }

    fun plan(heights: List<Int>): WordCardPrintPlan {
        require(heights.all { it > 0 })
        val omitted = heights.indices.filter { heights[it] > bottom - top }
        val pages = mutableListOf<List<WordCardPrintRow>>()
        var page = mutableListOf<WordCardPrintRow>()
        var position = top
        var count = 0
        for (row in heights.indices.filter { heights[it] <= bottom - top }.chunked(columns)) {
            val rowHeight = row.maxOf { heights[it] }
            if (rowHeight > bottom - position || count + row.size > 6) {
                pages.add(page)
                page = mutableListOf()
                position = top
                count = 0
            }
            page.add(WordCardPrintRow(row, position, rowHeight))
            position += rowHeight
            count += row.size
        }
        if (page.isNotEmpty()) pages.add(page)
        return WordCardPrintPlan(pages, omitted)
    }
}

internal data class PrintableWordCard(val word: String, val answer: List<String>)

internal fun printableWordCard(item: VocabularyItem): PrintableWordCard {
    val word = item.word.trim()
    val answer = listOfNotNull(item.translation?.trim()?.takeIf { it.isNotEmpty() },
        item.example?.trim()?.takeIf { it.isNotEmpty() && it != word }).distinct()
    return PrintableWordCard(word, answer)
}

internal const val cardFrontAnswerGap = 8
internal const val cardAnswerNoteGap = 5
private const val cardMinHeight = 104
private const val cardVerticalPadding = 28
private val cardFontSteps = listOf(
    listOf(17, 13, 11), listOf(15, 12, 11), listOf(13, 11, 10), listOf(11, 10, 10), listOf(10, 10, 10),
)

internal data class MeasuredCardText<T>(val value: T, val height: Int)
internal data class FittedWordCard<T>(
    val front: MeasuredCardText<T>, val answer: List<MeasuredCardText<T>>, val answerHeight: Int, val height: Int,
)

internal fun <T> fitWordCard(
    card: PrintableWordCard, fold: Boolean, textWidth: Int,
    measure: (String, Int, Boolean, Int) -> MeasuredCardText<T>,
): FittedWordCard<T>? {
    require(card.word.isNotBlank() && textWidth > 0)
    val budget = WordCardA4.bottom - WordCardA4.top
    for ((headPt, meaningPt, notePt) in cardFontSteps) {
        val front = measure(card.word, headPt, true, textWidth)
        val answer = card.answer.mapIndexed { index, text ->
            measure(text, if (index == 0) meaningPt else notePt, false, textWidth)
        }
        require(front.height >= 0 && answer.all { it.height >= 0 })
        val answerHeight = answer.sumOf { it.height } + (answer.size - 1).coerceAtLeast(0) * cardAnswerNoteGap
        val content = if (fold) maxOf(front.height, answerHeight)
            else front.height + (if (answer.isEmpty()) 0 else cardFrontAnswerGap + answerHeight)
        val height = maxOf(cardMinHeight, content + cardVerticalPadding)
        if (height <= budget) return FittedWordCard(front, answer, answerHeight, height)
    }
    return null
}
