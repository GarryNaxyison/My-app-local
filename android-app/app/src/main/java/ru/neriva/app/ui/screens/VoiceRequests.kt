package ru.neriva.app.ui.screens

import androidx.compose.runtime.*
import androidx.lifecycle.viewModelScope
import java.io.File
import kotlinx.coroutines.*
import retrofit2.HttpException
import ru.neriva.app.R
import ru.neriva.app.data.api.PracticeMessage
import ru.neriva.app.data.api.SpeechProfile
import ru.neriva.app.data.api.VoiceTextResponse

internal abstract class VoiceRequestState : RecordingViewModel() {
    var profile by mutableStateOf<SpeechProfile?>(null)

    fun launchRequest(action: suspend () -> Unit) {
        viewModelScope.launch { action() }
    }

    protected suspend fun request(voice: Boolean, action: suspend (File?) -> Unit) {
        if (busy || voice != (clip != null) || (voice && profile?.canRecord == false)) return
        val file = clip
        busy = true
        error = null
        stopPreview()
        try {
            if (file != null && !withContext(Dispatchers.IO) { file.hasAudio() }) {
                error = R.string.speech_unclear
                return
            }
            action(file)
            if (file != null) replaceClip(null)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: Exception) {
            error = if (!voice) R.string.request_failed else when ((e as? HttpException)?.code()) {
                402 -> R.string.speech_premium
                429 -> R.string.speech_limit
                else -> R.string.speech_upload_failed
            }
        } finally {
            busy = false
        }
    }
}

internal class PracticeChatState : VoiceRequestState() {
    val input = mutableStateOf("")
    val messages = mutableStateOf(listOf<Pair<String, String>>())
    var replyAudio by mutableStateOf<String?>(null)

    private fun accept(text: String, response: PracticeMessage) {
        val reply = requireNotNull(response.message?.trim()?.takeIf(String::isNotEmpty))
        messages.value = messages.value + listOf("user" to text, "ai" to reply)
        profile = response.user ?: profile
    }

    suspend fun sendText(send: suspend (String) -> PracticeMessage) {
        val draft = input.value
        if (draft.isBlank()) return
        request(false) {
            accept(draft.trim(), send(draft.trim()))
            if (input.value == draft) input.value = ""
        }
    }

    suspend fun sendRecording(label: String, send: suspend (File) -> PracticeMessage) {
        request(true) { file ->
            val response = send(requireNotNull(file))
            accept(response.transcript?.trim().orEmpty().ifBlank { label }, response)
            replyAudio = response.audioUrl
        }
    }
}

internal class VoiceToolState : VoiceRequestState() {
    var output by mutableStateOf<String?>(null)
        private set

    suspend fun convert(send: suspend (File) -> VoiceTextResponse) {
        request(true) { file ->
            val response = send(requireNotNull(file))
            val text = listOfNotNull(response.transcript, response.translation)
                .map { it.trim() }.filter { it.isNotEmpty() }.distinct().joinToString("\n\n")
                .ifBlank { response.result.orEmpty().trim() }
            require(text.isNotEmpty())
            output = text
            profile = response.user ?: profile
        }
    }
}
