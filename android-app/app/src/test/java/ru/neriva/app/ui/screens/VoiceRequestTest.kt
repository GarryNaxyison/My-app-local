package ru.neriva.app.ui.screens

import java.io.File
import java.io.IOException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import ru.neriva.app.data.api.*

class VoiceRequestTest {
    @Test fun notesKeepFullPhrasesEvenWhenPronunciationTargetsAreShortened() = runBlocking {
        val vm = PracticeChatState()
        val phrase = "Long sentence. ".repeat(14).trim()
        vm.input.value = "Unrelated draft"
        vm.sendText { PracticeMessage(message = "Reply", correctionAudioText = phrase, questionAudioText = " Ready? ") }
        assertEquals(listOf(phrase, "Ready?"), vm.messages.value.last().suggestions)
        assertTrue(vm.messages.value.first().suggestions.isEmpty())
        assertEquals(listOf("Hello"), noteSuggestions(" Hello ", "HELLO", " "))
        assertTrue(noteSuggestions(null, "  ").isEmpty())
    }

    @Test fun practiceTargetsStayWithTheirOwnReplyAndNeverUseTheDraft() = runBlocking {
        val vm = PracticeChatState()
        vm.input.value = "My original answer"
        vm.sendText { PracticeMessage(message = "First", correctionAudioText = " I went. ", questionAudioText = "Where?") }
        vm.input.value = "Another answer"
        vm.sendText { PracticeMessage(message = "Second", correctionAudioText = " Fine ", questionAudioText = "Fine") }
        vm.input.value = "Third answer"
        vm.sendText { PracticeMessage(message = "Third", correctionAudioText = "  ") }
        val lines = vm.messages.value
        assertNull(lines.first().modelPhrase)
        assertEquals("I went.", lines[1].modelPhrase)
        assertEquals("Where?", lines[1].question)
        assertEquals("Fine", lines[3].modelPhrase)
        assertNull(lines[3].question)
        assertNull(lines[5].modelPhrase)
        assertNull(lines[5].question)
    }

    private fun clip() = File.createTempFile("voice-", ".wav").apply {
        writeBytes(ByteArray(44) + byteArrayOf(2, 1))
    }

    @Test fun failedVoiceNeverAddsPhantomMessagesAndRetryKeepsTextDraft() = runBlocking {
        val vm = PracticeChatState()
        val file = clip()
        try {
            vm.input.value = "draft"
            vm.replaceClip(file)
            vm.sendRecording("Voice") { throw IOException() }
            assertNotNull(vm.error)
            vm.sendRecording("Voice") { PracticeMessage(message = " ") }
            assertTrue(vm.messages.value.isEmpty())
            assertTrue(file.exists())
            vm.sendRecording("Voice") {
                assertEquals(file, it)
                vm.sendRecording("Voice") { fail("double send"); PracticeMessage() }
                PracticeMessage(transcript = "Hi", message = "Hello!", questionAudioText = "How are you?")
            }
            assertEquals(listOf("user" to "Hi", "ai" to "Hello!"), vm.messages.value.map { it.role to it.text })
            assertEquals("How are you?", vm.messages.value.last().question)
            assertEquals("draft", vm.input.value)
            assertFalse(file.exists())
            assertNull(vm.error)
        } finally { file.delete() }
    }

    @Test fun textFailureAndConcurrentEditDoNotLoseDraft() = runBlocking {
        val vm = PracticeChatState()
        vm.input.value = "First"
        vm.sendText { throw IOException() }
        assertEquals("First", vm.input.value)
        assertTrue(vm.messages.value.isEmpty())
        vm.sendText { vm.input.value = "Next"; PracticeMessage(message = "OK") }
        assertEquals("Next", vm.input.value)
        assertEquals("First", vm.messages.value.first().text)
    }

    @Test fun toolPreservesClipUntilUsefulResultAndDeduplicatesTranslation() = runBlocking {
        val vm = VoiceToolState()
        val file = clip()
        try {
            vm.replaceClip(file)
            vm.convert { VoiceTextResponse(transcript = " ") }
            assertNotNull(vm.error)
            assertTrue(file.exists())
            vm.convert { VoiceTextResponse(transcript = " Hello ", translation = "Hello", user = SpeechProfile(4, 2)) }
            assertEquals("Hello", vm.output)
            assertEquals(2, vm.profile?.remaining)
            assertFalse(file.exists())
        } finally { file.delete() }
    }

    @Test fun silenceIsNotSentAndCanBeDiscarded() = runBlocking {
        val vm = VoiceToolState()
        val file = clip()
        try {
            file.writeBytes(ByteArray(80))
            vm.replaceClip(file)
            vm.convert { fail("silent upload"); VoiceTextResponse() }
            assertNotNull(vm.error)
            assertTrue(file.exists())
            vm.replaceClip(null)
            assertFalse(file.exists())
        } finally { file.delete() }
    }
}
