package ru.neriva.app.ui.screens

import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlinx.serialization.json.Json
import org.junit.Assert.*
import org.junit.Test
import ru.neriva.app.audio.writeWave
import ru.neriva.app.audio.isVoiceCacheFile
import ru.neriva.app.data.api.*

class SpeechTest {
    @Test fun uploadFailureKeepsTheSameTargetAndAudioUntilManualRetry() = kotlinx.coroutines.runBlocking {
        val vm = SpeechViewModel()
        vm.useCorrection("I went home.")
        val file = File.createTempFile("voice-", ".wav")
        try {
            file.writeBytes(ByteArray(44) + byteArrayOf(1, 2))
            vm.replaceClip(file)
            vm.select("went")
            assertEquals("I went home.", vm.progress.target)
            val failure = runCatching {
                vm.checkDraft(false) { _, _, _ -> throw java.io.IOException() }
            }
            assertTrue(failure.exceptionOrNull() is java.io.IOException)
            assertEquals(file, vm.clip)
            assertTrue(file.exists())
            vm.checkDraft(false) { recording, target, shadowing ->
                assertEquals(file, recording)
                assertEquals("I went home.", target)
                assertFalse(shadowing)
                SpeechAttempt(target = target, score = 84)
            }
            assertEquals(84, vm.progress.report?.score)
            assertNull(vm.clip)
            assertFalse(file.exists())
            vm.select("went")
            assertEquals("went", vm.progress.target)
        } finally {
            file.delete()
        }
    }

    @Test fun replacingAndDiscardingAClipKeepsThePriorScore() = kotlinx.coroutines.runBlocking {
        val vm = SpeechViewModel()
        vm.select("Hello")
        val first = File.createTempFile("voice-", ".wav")
        val second = File.createTempFile("voice-", ".wav")
        val third = File.createTempFile("voice-", ".wav")
        try {
            first.writeBytes(ByteArray(44) + byteArrayOf(1, 2))
            vm.replaceClip(first)
            vm.checkDraft(true) { _, target, _ -> SpeechAttempt(target, score = 72) }
            vm.replaceClip(second)
            vm.replaceClip(third)
            assertFalse(second.exists())
            assertTrue(third.exists())
            vm.replaceClip(null)
            assertFalse(third.exists())
            assertEquals(72, vm.progress.report?.score)
        } finally {
            listOf(first, second, third).forEach { it.delete() }
        }
    }

    @Test fun shadowingRejectsSilenceAndRetainsUnscoredDraftUntilDiscard() = kotlinx.coroutines.runBlocking {
        val vm = SpeechViewModel()
        vm.select("Ready")
        val file = File.createTempFile("voice-", ".wav")
        try {
            file.writeBytes(ByteArray(80))
            vm.replaceClip(file)
            vm.checkDraft(true) { _, _, _ -> error("silent upload") }
            assertNotNull(vm.error)
            assertTrue(file.exists())
            file.appendBytes(byteArrayOf(1, 2))
            val failed = runCatching {
                vm.checkDraft(true) { _, target, shadowing ->
                    assertTrue(shadowing)
                    SpeechAttempt(target = target)
                }
            }
            assertTrue(failed.exceptionOrNull() is IllegalArgumentException)
            assertTrue(file.exists())
            vm.replaceClip(null)
            assertFalse(file.exists())
            assertNull(vm.error)
        } finally {
            file.delete()
        }
    }

    private val json = Json { ignoreUnknownKeys = true }

    @Test fun lessonRetryOnlyUsesTheExplicitCorrection() {
        val feedback = LessonResponse(feedback = "Good job", transcript = "I goed")
        assertNull(feedback.practiceTarget())
        assertNull(feedback.copy(correctionAudioText = "  ").practiceTarget())
        assertEquals("I went.", feedback.copy(correctionAudioText = "  I went.\nNext line").practiceTarget())
        val long = "😀".repeat(161)
        assertEquals("😀".repeat(160), feedback.copy(correctionAudioText = long).practiceTarget())
        assertEquals("Start here.", feedback.copy(correctionAudioText = "Start here. " + long).practiceTarget())
    }

    @Test fun lessonCorrectionSurvivesReentryWhilePracticingAWord() {
        val vm = SpeechViewModel()
        assertFalse(vm.useCorrection(""))
        assertTrue(vm.useCorrection("I went home."))
        assertEquals("I went home.", vm.progress.target)
        vm.select("went")
        assertFalse(vm.useCorrection("I went home."))
        assertEquals("went", vm.progress.target)
        assertEquals("I went home.", vm.phrase)
    }

    @Test fun targetAndVoiceBudgetComeFromServer() {
        val task = json.decodeFromString<SpeechAttempt>("""{"target":"Try this","user":{"voice_limit":5,"voice_today":3}}""")
        assertEquals("Try this", task.target)
        assertEquals(2, task.user?.remaining)
        assertEquals(0, SpeechProfile(limit = 1, used = 3).remaining)
        assertNull(SpeechProfile(limit = 2).remaining)
    }

    @Test fun sampleUsesTheSameBudgetAsRecording() {
        val profile = SpeechProfile(limit = 2, used = 1, premium = true)
        assertTrue(profile.canRecord)
        assertEquals(0, profile.afterSample().remaining)
        assertFalse(profile.afterSample().canRecord)
        assertFalse(profile.copy(premium = false).canRecord)
        assertNull(SpeechProfile().afterSample().remaining)
    }

    @Test fun prioritizeSoundAndCompareOnlyReliableAttemptsOnSameTarget() {
        val response = json.decodeFromString<SpeechAttempt>("""{"target":"Try this","transcript":"Try dis",
            "pronunciation":{"score":0,"feedback":"Slow down","average_confidence":0.45,"confidence_source":"logprobs",
            "phoneme_issues":[{"word":"this","expected_sound":"θ","tip":"Tongue forward"}],"problem_words":[{"word":"Try"}]}}""")
        val report = response.pronunciation!!
        assertEquals("this", report.focus?.word)
        assertEquals("Try", report.copy(sounds = emptyList()).focus?.word)
        assertEquals("θ", report.focus?.expected)
        val first = SpeechProgress(response.target).accept(response)
        assertEquals(0, first.report?.score)
        val improved = first.accept(response.copy(pronunciation = report.copy(score = 75)))
        assertEquals(75, improved.delta)
        val uncertain = report.copy(confidence = 0.449, score = 95)
        val retry = improved.accept(response.copy(pronunciation = uncertain))
        assertTrue(retry.retry)
        assertNull(retry.report)
        assertNull(retry.delta)
        assertEquals(5, retry.accept(response.copy(pronunciation = report.copy(score = 80))).delta)
        assertFalse(uncertain.copy(source = "audio_model").uncertain)
        assertNull(improved.accept(response.copy(target = "this")).delta)
    }

    @Test fun shadowingFallbackAndBonusSurviveMissingDetailedReport() {
        val result = json.decodeFromString<SpeechAttempt>(
            """{"target":"Read","feedback":"Try again","score":54,"bonus_xp":3,"pronunciation":null}"""
        )
        val progress = SpeechProgress("Read").accept(result)
        assertEquals(54, progress.report?.score)
        assertEquals("Try again", progress.report?.feedback)
        assertEquals(3, progress.bonusXp)
    }

    @Test fun cleanupOnlyTargetsGeneratedRecordings() {
        assertTrue(isVoiceCacheFile("voice-12345.wav"))
        assertFalse(isVoiceCacheFile("voice-notes.wav"))
        assertFalse(isVoiceCacheFile("voice-12345.txt"))
        assertFalse(isVoiceCacheFile("notes-12345.wav"))
    }

    @Test(expected = IllegalArgumentException::class)
    fun emptyRecordingIsNotAnAudioAttempt() {
        val file = File.createTempFile("speech-empty", ".wav")
        try { writeWave(file, 16000) {} } finally { file.delete() }
    }

    @Test fun digitalSilenceCannotBecomeAnUploadableRecording() {
        val file = File.createTempFile("speech-silent", ".wav")
        try {
            org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
                writeWave(file, 16000) { it.write(ByteArray(3200)) }
            }
        } finally {
            file.delete()
        }
    }

    @Test fun waveHeaderPreservesFirstAndLastSamples() {
        val file = File.createTempFile("speech-test", ".wav")
        try {
            val samples = byteArrayOf(1, 2, 3, 4, 5, 6)
            writeWave(file, 16000) { it.write(samples) }
            val bytes = file.readBytes()
            val header = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
            assertEquals("RIFF", String(bytes, 0, 4))
            assertEquals(bytes.size - 8, header.getInt(4))
            assertEquals(16000, header.getInt(24))
            assertEquals(samples.size, header.getInt(40))
            assertArrayEquals(samples, bytes.copyOfRange(44, bytes.size))
        } finally { file.delete() }
    }
}
