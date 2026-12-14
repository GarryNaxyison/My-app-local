package ru.neriva.app.ui.screens

import androidx.compose.runtime.*
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import java.io.File
import kotlinx.coroutines.*
import retrofit2.HttpException
import ru.neriva.app.R
import ru.neriva.app.data.api.LessonResponse

// The recorder writes a 44-byte header followed by mono PCM16 samples.
private fun File.hasAudio(): Boolean = inputStream().buffered().use { input ->
    if (input.skip(44) != 44L) return@use false
    val bytes = ByteArray(8192)
    var count = input.read(bytes)
    while (count > 0) {
        for (i in 0 until count) if (bytes[i] != 0.toByte()) return@use true
        count = input.read(bytes)
    }
    false
}

internal class LessonSubmission(private val player: ClipPlayback = LessonClipPlayer()) : ViewModel() {
    var previewing by mutableStateOf(false)
        private set
    var previewFailed by mutableStateOf(false)
        private set
    private var playbackId = 0L

    fun stopPreview() {
        playbackId++
        previewing = false
        player.stop()
    }

    fun togglePreview() {
        val file = clip ?: return
        if (busy || result != null) return
        if (previewing) return stopPreview()
        val id = ++playbackId
        previewFailed = false
        previewing = true
        player.play(file) { success ->
            if (playbackId == id) {
                stopPreview()
                previewFailed = !success
            }
        }
    }

    var clip by mutableStateOf<File?>(null)
        private set
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<Int?>(null)
    var result by mutableStateOf<LessonResponse?>(null)
        private set
    var fromVoice by mutableStateOf(false)
        private set

    fun replaceClip(next: File?) {
        stopPreview()
        previewFailed = false
        if (clip != next) clip?.delete()
        clip = next
        error = null
    }

    fun submit(send: suspend (File?) -> LessonResponse) {
        viewModelScope.launch { checkAnswer(send) }
    }

    internal suspend fun checkAnswer(send: suspend (File?) -> LessonResponse) {
        if (busy || result != null) return
        stopPreview()
        busy = true
        error = null
        val file = clip
        try {
            if (file != null && !withContext(Dispatchers.IO) { file.hasAudio() }) {
                error = R.string.speech_unclear
                return
            }
            val response = send(file)
            require(!response.feedback.isNullOrBlank())
            fromVoice = file != null || response.fromVoice
            result = response
            replaceClip(null)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = if (file == null) R.string.today_check_failed else when ((e as? HttpException)?.code()) {
                402 -> R.string.speech_premium
                429 -> R.string.speech_limit
                400 -> R.string.speech_unclear
                else -> R.string.today_check_failed
            }
        } finally {
            busy = false
        }
    }

    override fun onCleared() {
        replaceClip(null)
    }
}
