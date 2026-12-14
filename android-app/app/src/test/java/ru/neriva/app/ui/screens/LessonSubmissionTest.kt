package ru.neriva.app.ui.screens

import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import ru.neriva.app.data.api.LessonResponse
import ru.neriva.app.data.repo.StudyState

class LessonSubmissionTest {
    @Test fun failedUploadKeepsRecordingUntilSuccessfulRetry() = runBlocking {
        val vm = LessonSubmission()
        val file = File.createTempFile("voice-", ".wav")
        try {
            file.writeBytes(ByteArray(44) + byteArrayOf(1, 2))
            vm.replaceClip(file)
            vm.checkAnswer { throw java.io.IOException() }
            assertTrue(file.exists())
            assertNotNull(vm.error)
            vm.checkAnswer { LessonResponse(feedback = " ") }
            assertTrue(file.exists())
            vm.checkAnswer {
                assertEquals(file, it)
                vm.checkAnswer { error("duplicate") }
                LessonResponse(feedback = "Good", transcript = "Hello")
            }
            assertEquals("Hello", vm.result?.transcript)
            assertFalse(file.exists())
            assertFalse(vm.busy)
            assertNull(vm.error)
            assertEquals("voice", StudyState().beginLesson("id", "Task")
                .finishLesson("id", "Good", voice = true).events.last().format)
        } finally {
            file.delete()
        }
    }

    @Test fun silentRecordingNeverSentAndDiscardAllowsText() = runBlocking {
        val vm = LessonSubmission()
        val file = File.createTempFile("voice-", ".wav")
        try {
            file.writeBytes(ByteArray(128))
            vm.replaceClip(file)
            var calls = 0
            vm.checkAnswer { calls++; LessonResponse(feedback = "bad") }
            assertEquals(0, calls)
            assertNull(vm.result)
            vm.replaceClip(null)
            assertFalse(file.exists())
            vm.checkAnswer { assertNull(it); LessonResponse(feedback = "Text") }
            assertEquals("Text", vm.result?.feedback)
        } finally {
            file.delete()
        }
    }
}
