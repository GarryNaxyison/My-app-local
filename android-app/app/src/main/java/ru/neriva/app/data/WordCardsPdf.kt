package ru.neriva.app.data

import android.content.Context
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.net.Uri
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import ru.neriva.app.R
import ru.neriva.app.data.model.VocabularyItem

private fun cardText(text: String, points: Int, bold: Boolean, width: Int): MeasuredCardText<StaticLayout> {
    val paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.rgb(25, 35, 59)
        textSize = points.toFloat()
        typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
    }
    val layout = StaticLayout.Builder.obtain(text, 0, text.length, paint, width)
        .setAlignment(Layout.Alignment.ALIGN_CENTER)
        .build()
    return MeasuredCardText(layout, layout.height)
}

internal data class WordCardsPdfResult(val written: Boolean, val omitted: List<String>)

internal fun writeWordCards(
    context: Context, uri: Uri, items: List<VocabularyItem>, fold: Boolean, canWrite: () -> Boolean,
): WordCardsPdfResult {
    val paper = WordCardA4
    val cards = items.map(::printableWordCard).filter { it.word.isNotBlank() }
    require(cards.isNotEmpty())
    val fitted = cards.map { fitWordCard(it, fold, paper.slot(0, fold).textWidth, ::cardText) }
    val plan = paper.plan(fitted.map { it?.height ?: paper.bottom - paper.top + 1 })
    val omitted = plan.omitted.map { cards[it].word }
    if (plan.pages.isEmpty()) return WordCardsPdfResult(written = false, omitted = omitted)

    val logo = BitmapFactory.decodeResource(context.resources, R.drawable.neriva_brand_symbol)
    val border = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.rgb(75, 85, 255)
        style = Paint.Style.STROKE
        strokeWidth = 1f
    }
    val divider = Paint(border).apply { pathEffect = DashPathEffect(floatArrayOf(4f, 4f), 0f) }
    val header = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.rgb(25, 35, 59)
        typeface = Typeface.DEFAULT_BOLD
        textSize = 20f
    }
    val pageNumber = Paint(header).apply {
        textAlign = Paint.Align.RIGHT
        textSize = 10f
    }
    val pdf = PdfDocument()
    try {
        for ((index, rows) in plan.pages.withIndex()) {
            val page = pdf.startPage(PdfDocument.PageInfo.Builder(paper.width, paper.height, index + 1).create())
            try {
                val canvas = page.canvas
                canvas.drawBitmap(logo, null, android.graphics.RectF(32f, 26f, 92f, 59.34f), null)
                canvas.drawText(context.getString(R.string.app_name), 104f, 50f, header)
                canvas.drawText("${index + 1} / ${plan.pages.size}", (paper.width - paper.margin).toFloat(), 50f, pageNumber)
                for (row in rows) row.cards.forEachIndexed { column, cardIndex ->
                    val card = checkNotNull(fitted[cardIndex])
                    val slot = paper.slot(column, fold)
                    val y = row.top.toFloat()
                    val h = row.height.toFloat()
                    canvas.drawRect(slot.left, y, slot.right, y + h, border)
                    val foldX = slot.foldX
                    if (foldX != null) {
                        canvas.drawLine(foldX, y, foldX, y + h, divider)
                        canvas.drawCentered(card.front.value, slot.front.center, y + (h - card.front.height) / 2f)
                        canvas.drawAnswer(card.answer, slot.answer.center, y + (h - card.answerHeight) / 2f)
                    } else {
                        val gap = if (card.answer.isEmpty()) 0 else cardFrontAnswerGap
                        val textY = y + (h - card.front.height - gap - card.answerHeight) / 2f
                        canvas.drawCentered(card.front.value, slot.front.center, textY)
                        canvas.drawAnswer(card.answer, slot.answer.center, textY + card.front.height + gap)
                    }
                }
            } finally {
                pdf.finishPage(page)
            }
        }
        check(canWrite()) { "Export belongs to a replaced account session" }
        requireNotNull(context.contentResolver.openOutputStream(uri, "wt")).use(pdf::writeTo)
        return WordCardsPdfResult(written = true, omitted = omitted)
    } finally {
        pdf.close()
    }
}

private fun Canvas.drawAnswer(blocks: List<MeasuredCardText<StaticLayout>>, centerX: Float, top: Float) {
    var y = top
    for (block in blocks) {
        drawCentered(block.value, centerX, y)
        y += block.height + cardAnswerNoteGap
    }
}

private fun Canvas.drawCentered(layout: StaticLayout, centerX: Float, top: Float) {
    save()
    translate(centerX - layout.width / 2f, top)
    layout.draw(this)
    restore()
}
