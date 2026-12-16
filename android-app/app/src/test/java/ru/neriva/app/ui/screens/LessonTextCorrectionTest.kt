package ru.neriva.app.ui.screens

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlinx.serialization.json.Json
import ru.neriva.app.data.api.LessonCorrectionEntry
import ru.neriva.app.data.api.LessonResponse

class LessonTextCorrectionTest {
    @Test
    fun ordinaryLessonWirePayloadAcceptsMistakesAndLegacyFeedback() {
        val json = Json { ignoreUnknownKeys = true }
        val result = json.decodeFromString<LessonResponse>(
            """{"feedback":"Use the past.","transcript":"I goed home.","mistakes":[{"word":"goed","correction":"went","explanation":"Use the irregular past.","added_at":"2026-12-16T12:00:00Z"}],"replayed":true}"""
        )
        assertEquals("went", LessonTextCorrection.find(result.transcript.orEmpty(), result.mistakes)?.example)
        assertNull(json.decodeFromString<LessonResponse>("""{"feedback":"Good answer"}""").mistakes)
        assertNull(json.decodeFromString<LessonResponse>("""{"feedback":"Good answer","mistakes":null}""").mistakes)
    }

    @Test
    fun picksOneCorrectionGroundedInTheAnswer() {
        val result = LessonTextCorrection.find(
            "Yesterday I goed home. It was fun.",
            listOf(
                LessonCorrectionEntry("I did", "I have done", "Not in the answer."),
                LessonCorrectionEntry("was", "was", "Not a correction."),
                LessonCorrectionEntry("I  goed", "I went", "Use went for the past of go."),
                LessonCorrectionEntry("fun", "enjoyable", "Another suggestion."),
            )
        )

        assertEquals(LessonTextCorrection("I goed", "I went", "Use went for the past of go."), result)
    }

    @Test
    fun noStructuredApplicableCorrectionLeavesFullFeedbackAsFallback() {
        assertNull(LessonTextCorrection.find("I bought bread.", null))
        assertNull(LessonTextCorrection.find("I bought bread.", emptyList()))
        assertNull(LessonTextCorrection.find("I bought bread.", listOf(
            LessonCorrectionEntry("read", "read aloud", null),
            LessonCorrectionEntry("bread", " ", null),
            LessonCorrectionEntry("bought ", " bought", "Same wording."),
        )))
    }

    @Test
    fun capitalisationChangeMustMatchTheLearnersActualCase() {
        val casing = listOf(LessonCorrectionEntry("i went", "I went", null))
        assertNull(LessonTextCorrection.find("I went home.", casing))
        assertEquals(LessonTextCorrection("i went", "I went", null), LessonTextCorrection.find("i went home.", casing))
    }

    @Test
    fun trimsBlankExplanationAndDoesNotNeedToInventOne() {
        assertEquals(
            LessonTextCorrection("Goed", "went", null),
            LessonTextCorrection.find("Goed home.", listOf(LessonCorrectionEntry("goed", " went ", " ")))
        )
    }

    @Test
    fun localPracticeKeepsEditsWhenClosedAndReopened() {
        val initial = LessonTextPractice()
        val opened = initial.open("I goed home.")
        assertTrue(opened.isOpen)
        assertEquals("I goed home.", opened.draft)

        val edited = opened.edit("I went home.")
        assertEquals(edited, LessonTextPractice.restore(edited.save()))
        val closed = edited.close()
        assertFalse(closed.isOpen)
        assertEquals("I went home.", closed.open("I goed home.").draft)
    }

    @Test
    fun blankDraftStaysBlankAndClosedDraftCannotChange() {
        val closed = LessonTextPractice().open("I goed home.").edit("").close()
        assertEquals("", LessonTextPractice.restore(closed.save()).open("I goed home.").draft)
        assertEquals(closed, closed.edit("late editor callback"))
        assertEquals(LessonTextPractice(), LessonTextPractice.restore(LessonTextPractice().save()))
    }
}
