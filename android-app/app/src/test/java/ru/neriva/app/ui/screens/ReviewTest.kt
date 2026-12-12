package ru.neriva.app.ui.screens

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.Assert.*
import org.junit.Test
import ru.neriva.app.data.api.*

class ReviewTest {
    private val due = LearningReview("mistake:abc", "mistake", "", "Coffee", "2026-12-10T09:00:00Z", "due")
    private val tutor = due.copy(source = "ai_tutor", lessonId = "lesson-2")

    @Test fun queueSkipsUnknownOrInvalidEntries() {
        assertNull(nextReview(emptyList()))
        assertEquals(due, nextReview(listOf(due.copy(id = ""), tutor.copy(lessonId = ""),
            due.copy(source = "other"), due.copy(dueAt = "bad"), due.copy(status = "bad"), due)))
    }

    @Test fun onlyReadyReviewsCanStart() {
        assertTrue(due.canStart(false, false))
        assertFalse(due.canStart(true, true))
        assertFalse(tutor.canStart(false, false))
        assertTrue(tutor.canStart(true, false))
        assertFalse(tutor.copy(status = "upcoming").canStart(true, false))
    }

    @Test fun tutorSessionSupportsServerAndLegacyCasing() {
        for (data in listOf("""{"ID":"s","LessonID":"l","CurrentStage":"reading","Status":"active"}""",
            """{"id":"s","lesson_id":"l","current_stage":"reading","status":"active"}""")) {
            val session = Json.decodeFromString<ru.neriva.app.data.model.AiTutorSession>(data)
            assertEquals("s", session.id)
            assertEquals("l", session.lessonId)
            assertEquals("reading", session.currentStage)
            assertEquals("active", session.status)
        }
    }

    @Test fun reviewIdentifiersMatchServerFields() {
        val result = Json.decodeFromString<LearningReviews>("""{"items":[{"source":"ai_tutor","lesson_id":"lesson-2","due_at":"2026-12-10T09:00:00Z","status":"upcoming"}]}""")
        assertEquals("lesson-2", nextReview(result.items)?.lessonId)
        assertEquals("""{"text":"hi","review_id":"mistake:abc"}""", Json.encodeToString(MistakeAnswer("hi", due.id)))
        assertEquals("""{"text":"hi"}""", Json.encodeToString(MistakeAnswer("hi")))
    }
}
