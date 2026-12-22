package ru.neriva.app.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import ru.neriva.app.data.model.VocabularyItem

class WordCardPaginationTest {
    @Test fun bothActualA4LayoutsUseTwoColumnsWithSixShortCardsPerSheet() {
        val paper = WordCardA4
        assertEquals(2, paper.columns)
        for (fold in listOf(true, false)) {
            val left = paper.slot(0, fold)
            val right = paper.slot(1, fold)
            assertTrue(left.right < right.left)
            assertEquals(paper.margin.toFloat(), left.left)
            assertTrue(right.right <= paper.width - paper.margin)
            for (slot in listOf(left, right)) {
                assertTrue(slot.textWidth > 0)
                if (fold) {
                    assertEquals(slot.left, slot.front.left)
                    assertEquals(slot.front.right, slot.answer.left)
                    assertEquals(slot.right, slot.answer.right)
                    assertEquals(slot.front.right, slot.foldX)
                    assertEquals(slot.front.right - slot.front.left, slot.answer.right - slot.answer.left)
                } else {
                    assertNull(slot.foldX)
                    assertEquals(slot.front, slot.answer)
                }
            }
        }
        for (count in listOf(1, 6, 7, 12, 13)) {
            val plan = paper.plan(List(count) { 104 })
            assertEquals((count + 5) / 6, plan.pages.size)
            assertEquals((0 until count).toList(), plan.pages.flatten().flatMap { it.cards })
            assertTrue(plan.pages.all { page -> page.sumOf { it.cards.size } <= 6 })
            assertTrue(plan.pages.flatten().all { it.top >= paper.top && it.top + it.height <= paper.bottom })
        }
        assertEquals(listOf(listOf(0, 1), listOf(2, 3), listOf(4, 5)), paper.plan(List(6) { 104 }).pages.single().map { it.cards })
        assertEquals(listOf(6), paper.plan(List(7) { 104 }).pages.last().single().cards)
    }

    @Test fun examplesAreOnlySuppliedContentAndKeepTheSameAnswerHalf() {
        val source = VocabularyItem(word = " Café naïf ", translation = " кафе ", example = "قهوة · 日本語 · café",
            context = "Never treat background context as an example")
        val text = printableWordCard(source)
        val fold = WordCardA4.slot(0, true)
        val fit = fitWordCard(text, true, fold.textWidth, ::fixtureMeasure)
        assertNotNull(fit)
        checkNotNull(fit)
        assertEquals("Café naïf", fit.front.value.text)
        assertEquals(listOf("кафе", "قهوة · 日本語 · café"), fit.answer.map { it.value.text })
        assertTrue(fit.answer.all { it.value.width == fold.textWidth && it.value.points >= 10 })
        assertEquals(emptyList<String>(), printableWordCard(VocabularyItem(word = "note", example = " note ", context = "not an example")).answer)
    }

    @Test fun longMixedScriptRowsShrinkOnlyToTheFloorOrAreOmittedWithoutReordering() {
        val longExample = "Пример café 日本語 مرحبا ".repeat(36)
        val impossibleExample = longExample.repeat(12)
        val set = listOf(
            VocabularyItem(word = "entrance", translation = "вход"),
            VocabularyItem(word = "識別", translation = "شناخت", example = impossibleExample),
            VocabularyItem(word = "Café", translation = "قهوة", example = longExample),
            VocabularyItem(word = "home", translation = "дом"),
        )
        val slot = WordCardA4.slot(0, true)
        val fits = set.map { fitWordCard(printableWordCard(it), true, slot.textWidth, ::fixtureMeasure) }
        assertNull(fits[1])
        val long = checkNotNull(fits[2])
        assertEquals(longExample.trim(), long.answer.last().value.text)
        assertTrue(long.answerHeight + 28 <= WordCardA4.bottom - WordCardA4.top)
        assertTrue((listOf(long.front) + long.answer).all { it.value.points >= 10 })
        val plan = WordCardA4.plan(fits.map { it?.height ?: WordCardA4.bottom - WordCardA4.top + 1 })
        assertEquals(listOf(1), plan.omitted)
        assertEquals(listOf(0, 2, 3), plan.pages.flatten().flatMap { it.cards })
        assertTrue(plan.pages.flatten().all { it.top + it.height <= WordCardA4.bottom })
        assertFalse(plan.pages.any { it.isEmpty() })
    }

    @Test fun theFloorNeverGoesBelowTenAndCanFitAWidthConstrainedCard() {
        val slot = WordCardA4.slot(0, true)
        val tried = mutableListOf<Int>()
        val fit = fitWordCard(PrintableWordCard("front", listOf("answer")), true, slot.textWidth) { text, points, _, width ->
            tried.add(points)
            MeasuredCardText(Probe(text, points, width), if (points == 10) 180 else 800)
        }
        assertNotNull(fit)
        assertEquals(10, tried.minOrNull())
        assertEquals(10, checkNotNull(fit).front.value.points)
    }

    @Test fun exactBottomFitsAndImpossibleContentDoesNotCreateEmptyPages() {
        val h = WordCardA4.bottom - WordCardA4.top
        val plan = WordCardA4.plan(listOf(h, h + 1, 104, 104))
        assertEquals(WordCardA4.bottom, plan.pages.first().single().let { it.top + it.height })
        assertEquals(2, plan.pages.size)
        assertEquals(listOf(1), plan.omitted)
        val impossible = WordCardA4.plan(listOf(h + 1))
        assertTrue(impossible.pages.isEmpty())
        assertEquals(listOf(0), impossible.omitted)
    }

    private data class Probe(val text: String, val points: Int, val width: Int)
    // A deterministic metric fixture exercises mixed-script wrap/height placement.
    // Android's StaticLayout supplies the real glyph measurements at runtime.
    private fun fixtureMeasure(text: String, points: Int, bold: Boolean, width: Int): MeasuredCardText<Probe> {
        val estimatedWidth = text.codePoints().toArray().sumOf { cp ->
            if (cp >= 0x3000) points + 1 else (points * if (bold) 3 else 2) / 5
        }
        val lines = maxOf(1, (estimatedWidth + width - 1) / width)
        return MeasuredCardText(Probe(text, points, width), lines * (points + 3))
    }
}
