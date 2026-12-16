package ru.neriva.app.ui.screens

import androidx.compose.runtime.*
import androidx.lifecycle.viewModelScope
import java.io.File
import java.io.IOException
import kotlinx.coroutines.*
import retrofit2.HttpException
import ru.neriva.app.R
import ru.neriva.app.data.api.LessonResponse

internal class LessonSubmission(player: ClipPlayback = LessonClipPlayer()) : RecordingViewModel(player) {
    var result by mutableStateOf<LessonResponse?>(null)
        private set
    var fromVoice by mutableStateOf(false)
        private set

    private var uncertainClip by mutableStateOf<File?>(null)
    val canReplayClip: Boolean get() = clip != null && clip === uncertainClip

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
            // The optional online practice capability belongs to the ephemeral lesson UI only.
            result = response.copy(textRetry = null, textRetryProfile = null)
            uncertainClip = null
            replaceClip(null)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (file != null && (e is IOException || ((e as? HttpException)?.code() ?: 0) in 500..599)) {
                uncertainClip = file
            }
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
}
