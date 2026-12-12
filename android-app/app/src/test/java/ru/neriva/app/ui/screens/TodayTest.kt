package ru.neriva.app.ui.screens

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.Assert.*
import org.junit.Test
import ru.neriva.app.data.api.*
import ru.neriva.app.data.model.UserProfile

class TodayTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test fun lessonAndPracticeUseServerFields() {
        val task = json.decodeFromString<LessonResponse>("""{"lesson":"Read","instruction":"Reply","user":{}}""")
        assertEquals("Read", task.lesson)
        assertEquals("Reply", task.instruction)
        assertEquals("""{"text":"Hi"}""", json.encodeToString(LessonAnswerRequest("Hi")))
        assertEquals("Good", json.decodeFromString<LessonResponse>("""{"feedback":"Good"}""").feedback)
        assertEquals("""{"text":"Hi"}""", json.encodeToString(PracticeRequest("Hi")))
        assertEquals("Hello", json.decodeFromString<PracticeMessage>("""{"reply":"Hello"}""").message)
    }

    @Test fun vocabularyAndMistakesFollowTheApi() {
        assertEquals("""{"answer_id":"opt-2"}""", json.encodeToString(WordChoiceRequest("opt-2")))
        val practice = json.decodeFromString<MistakePracticeResponse>(
            """{"empty":false,"mistake":{"word":"went","correction":"gone","explanation":"tense"}}"""
        )
        assertEquals("went", practice.mistake?.word)
        assertEquals("gone", practice.mistake?.correction)
        assertTrue(json.decodeFromString<MistakePracticeResponse>("""{"correct":true,"xp":5}""").correct)
    }

    @Test fun activeLessonHasPriorityOverPlanAndQuota() {
        val user = UserProfile(lessonLimit=1, practiceLimit=1)
        assertEquals("lesson", todayDestination(user))
        assertEquals("tutor", todayDestination(user.copy(premium=true)))
        assertEquals("lesson", todayDestination(user.copy(activeLessonPrompt="Task", premium=true, lessonsToday=1)))
        assertEquals("practice", todayDestination(user.copy(lessonsToday=1)))
        assertEquals("words", todayDestination(user.copy(lessonsToday=1, practiceToday=1)))
        assertEquals("mistakes", todayDestination(user.copy(lessonsToday=1, practiceToday=1, mistakes=2)))
    }

    @Test fun tutorPhasesFollowServerStages() {
        assertEquals(0, tutorPhase("story_intro"))
        assertEquals(1, tutorPhase("question_2"))
        assertEquals(2, tutorPhase("word_learn_4"))
        assertEquals(3, tutorPhase("word_recall_2"))
        assertEquals(4, tutorPhase("review_schedule"))
        assertNull(tutorPhase("unrecognized"))
    }
}
