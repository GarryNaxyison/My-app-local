package ru.neriva.app.ui.screens

import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import ru.neriva.app.data.api.LessonResponse
import ru.neriva.app.data.repo.StudyState

class LessonSubmissionTest {
    private class FakePlayer : ClipPlayback {
        val callbacks = mutableListOf<(Boolean) -> Unit>()
        var active: File? = null
        override fun play(file: File, finished: (Boolean) -> Unit) {
            active = file
            callbacks.add(finished)
        }
        override fun stop() { active = null }
    }

    @Test fun localPreviewCanStopReplayAndRecoverFromFailure() {
        val player = FakePlayer()
        val vm = LessonSubmission(player)
        val file = File.createTempFile("voice-", ".wav")
        try {
            vm.togglePreview()
            assertTrue(player.callbacks.isEmpty())
            vm.replaceClip(file)
            vm.togglePreview()
            assertEquals(file, player.active)
            assertTrue(vm.previewing)
            vm.togglePreview()
            assertFalse(vm.previewing)
            assertNull(player.active)
            vm.togglePreview()
            player.callbacks.first()(false)
            assertTrue(vm.previewing)
            assertFalse(vm.previewFailed)
            player.callbacks.last()(false)
            assertTrue(vm.previewFailed)
            assertFalse(vm.previewing)
            assertTrue(file.exists())
            assertNull(vm.result)
            vm.togglePreview()
            player.callbacks.last()(true)
            assertFalse(vm.previewFailed)
            assertFalse(vm.previewing)
            vm.togglePreview()
            vm.stopPreview()
            assertNull(player.active)
            assertEquals(file, vm.clip)
            vm.togglePreview()
            vm.replaceClip(null)
            assertNull(player.active)
            assertFalse(file.exists())
        } finally {
            file.delete()
        }
    }

    @Test fun previewStopsBeforeUploadAndCannotRestartDuringUpload() = runBlocking {
        val player = FakePlayer()
        val vm = LessonSubmission(player)
        val file = File.createTempFile("voice-", ".wav")
        try {
            file.writeBytes(ByteArray(44) + byteArrayOf(1, 2))
            vm.replaceClip(file)
            vm.togglePreview()
            vm.checkAnswer {
                assertNull(player.active)
                vm.togglePreview()
                assertFalse(vm.previewing)
                LessonResponse(feedback = "Done")
            }
            assertEquals("Done", vm.result?.feedback)
            assertFalse(file.exists())
        } finally {
            file.delete()
        }
    }

    @Test fun durationExcludesWaveHeaderAndRoundsUpShortClips() {
        assertEquals("0:00", lessonClipDuration(44))
        assertEquals("0:01", lessonClipDuration(46))
        assertEquals("1:05", lessonClipDuration(44 + 65 * 32000L))
    }

    @Test fun failedUploadKeepsRecordingUntilSuccessfulRetry() = runBlocking {
        val vm = LessonSubmission()
        val file = File.createTempFile("voice-", ".wav")
        try {
            file.writeBytes(ByteArray(44) + byteArrayOf(1, 2))
            vm.replaceClip(file)
            vm.checkAnswer { throw java.io.IOException() }
            assertTrue(file.exists())
            assertTrue(vm.canReplayClip)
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
            assertFalse(vm.canReplayClip)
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
