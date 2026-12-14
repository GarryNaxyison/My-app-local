package ru.neriva.app.ui.screens

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import ru.neriva.app.data.api.*

class TextPracticeTest {
    private val wire = NerivaApiClient.json
    private val fallback = listOf("Main idea?", "Which detail?")

    @Test fun unicodeLimitAndRequest() {
        assertFalse(validPassage("  "))
        assertTrue(validPassage("🚆".repeat(1200)))
        assertFalse(validPassage("🚆".repeat(1201)))
        assertEquals("""{"text":"Train"}""", wire.encodeToString(PassageRequest("Train")))
    }

    @Test fun scenarioAndTwoQuestionsUseServerContract() {
        val response = wire.decodeFromString<PassageResponse>(
            """{"scenario":"Meet a friend","questions":["When?","Where?"],"words":[{"word":"train","translation":"поезд"}]}"""
        )
        val tasks = readingTasks(response, fallback)
        assertFalse(tasks.fallback)
        assertEquals(listOf("Meet a friend", "When?", "Where?"), tasks.options)
        assertEquals("поезд", tasks.cards.single().translation)
    }

    @Test fun malformedQuestionsHaveUsableFallback() {
        for (response in listOf(null, PassageResponse(), PassageResponse(listOf("When?", " WHEN? ")))) {
            val tasks = readingTasks(response, fallback)
            assertTrue(tasks.fallback)
            assertEquals(fallback, tasks.options)
        }
        val tasks = readingTasks(PassageResponse(fallback, "x".repeat(241)), fallback)
        assertEquals(fallback, tasks.options)
        assertFalse(tasks.fallback)
    }

    @Test fun contextEscapesQuotesAndKeepsDraftAfterFailure() {
        val state = ReadingState(source = "Line 1\nLine \"2\"", task = "When?", answer = " Nine ")
        val context = wire.parseToJsonElement(state.prompt().substringAfter('\n')).jsonObject
        assertEquals(state.source, context.getValue("material").jsonPrimitive.content)
        assertEquals("When?", context.getValue("question").jsonPrimitive.content)
        assertEquals("Nine", context.getValue("answer").jsonPrimitive.content)
        assertEquals(" Nine ", state.checked(null).answer)
        assertTrue(state.checked(" ").failed)
        assertEquals("Correct", state.checked(" Correct ").feedback)
        assertEquals("", state.changeSource("new").answer)
        assertTrue(state.changeSource("new").task.isEmpty())
    }

    @Test fun readingDoesNotClearTheChatDraft() {
        val chat = PracticeChatState()
        chat.input.value = "My unfinished message"
        chat.messages.value = listOf(ChatLine("ai", "Hello"))
        val exercise = ReadingViewModel()
        exercise.source("Read the article.")
        exercise.choose("What happened?")
        exercise.answer("My draft")
        exercise.choose("What happened?")
        assertEquals("My draft", exercise.state.answer)
        exercise.choose("When?")
        assertEquals("", exercise.state.answer)
        assertEquals("My unfinished message", chat.input.value)
        assertEquals("Hello", chat.messages.value.single().text)
    }

    @Test fun retryDoesNotDropManualCardsOrDraft() {
        val draft = ReadingState(
            source = "When I arrived", task = "Main idea?", answer = "My draft",
            tasks = ReadingTasks(fallback, true, listOf(ReadingCard("arrive", "прибывать"))),
        )
        assertFalse(draft.canPrepare)
        assertTrue(ReadingState(source = draft.source).canPrepare)
        assertTrue(draft.copy(task = "", answer = "", tasks = readingTasks(null, fallback)).canPrepare)
    }

    @Test fun selectionUsesOnlyValidEditedPairs() {
        val first = ReadingCard("Train", "поезд")
        val duplicate = ReadingCard(" train ", "состав")
        assertTrue(printableReadingCards(listOf(first, duplicate)).isEmpty())
        assertTrue(printableReadingCards(listOf(ReadingCard("train", " "))).isEmpty())
        assertEquals("поезд", printableReadingCards(listOf(first, duplicate.copy(included = false))).single().translation)
        assertTrue(printableReadingCards((1..7).map { ReadingCard("word$it", "translation") }).isEmpty())
    }
}
