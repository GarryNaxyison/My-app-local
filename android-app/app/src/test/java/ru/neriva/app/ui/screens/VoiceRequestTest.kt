package ru.neriva.app.ui.screens

import java.io.File
import java.io.IOException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import ru.neriva.app.data.api.*

class VoiceRequestTest {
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
                PracticeMessage(transcript = "Hi", message = "Hello!")
            }
            assertEquals(listOf("user" to "Hi", "ai" to "Hello!"), vm.messages.value)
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
        assertEquals("First", vm.messages.value.first().second)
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
