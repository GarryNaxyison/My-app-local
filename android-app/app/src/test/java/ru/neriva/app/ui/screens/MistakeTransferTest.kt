package ru.neriva.app.ui.screens

import kotlinx.serialization.json.Json
import org.junit.Assert.*
import org.junit.Test
import ru.neriva.app.data.api.MistakePracticeResponse

class MistakeTransferTest {
    @Test fun choosesFreshExamplesAndAcceptsVariants() {
        val cases = listOf(
            Triple("I go home", "I went home", "Yesterday, I walked to the station!"),
            Triple("I go to the station", "I went to the station", "I walked yesterday to the park."),
            Triple("She go", "She goes", "Every evening she reads books"),
            Triple("I need pen", "I need a pen", "I’ll need an umbrella"),
            Triple("I need umbrella", "I need an umbrella", "I need an apple"),
            Triple("We is here", "We are here", "WE’RE  ALL READY!"),
            Triple("You is ready", "You are ready", "They’re outside now"),
            Triple("She didn’t went", "She did not go", "I didn't call Mia yesterday."),
            Triple("I did not called Mia", "I didn't call Mia", "Yesterday I did not text Leo"),
        )
        for ((original, correction, answer) in cases) {
            val task = requireNotNull(transferFor(original, correction, "en"))
            assertTrue(answer, task.accepts(answer))
            assertTrue(task.accepts(task.example))
            assertFalse(task.accepts(""))
            assertFalse(task.accepts(original))
        }
    }

    @Test fun doesNotGuessOtherRulesOrLanguages() {
        assertNull(transferFor("I go", "I went", "de"))
        assertNull(transferFor("They is tired", "They are happy", "en"))
        assertNull(transferFor("I need pen", "I need an apple", "en"))
        assertNull(transferFor("He did not saw me", "He did not see her", "en"))
        assertNull(transferFor("She goes", "She goes", "en"))
    }

    @Test fun usesConfirmedCorrectionAndServerLanguage() {
        val json = Json { ignoreUnknownKeys = true }
        val response = json.decodeFromString<MistakePracticeResponse>(
            """{"correct":true,"user":{"learning_language":"en"},"mistake":{"review_id":"mistake:123","word":"She go","correction":"She goes"}}"""
        )
        assertEquals("mistake:123", response.mistake?.reviewId)
        assertEquals(TransferTask.READS, response.transferTask())
        assertNull(response.copy(correct = false).transferTask())
        assertNull(response.copy(user = null).transferTask())
        assertNull(response.copy(mistake = null).transferTask())
    }
}
