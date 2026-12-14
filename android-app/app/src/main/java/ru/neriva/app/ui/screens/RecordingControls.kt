package ru.neriva.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import ru.neriva.app.R
import ru.neriva.app.ui.components.Microphone
import java.io.File

// The recorder writes a 44-byte header followed by mono PCM16 samples.
internal fun File.hasAudio(): Boolean = inputStream().buffered().use { input ->
    if (input.skip(44) != 44L) return@use false
    val bytes = ByteArray(8192)
    var count = input.read(bytes)
    while (count > 0) {
        for (i in 0 until count) if (bytes[i] != 0.toByte()) return@use true
        count = input.read(bytes)
    }
    false
}

internal abstract class RecordingViewModel(private val player: ClipPlayback = LessonClipPlayer()) : ViewModel() {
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
        if (busy) return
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
        protected set
    var error by mutableStateOf<Int?>(null)

    fun replaceClip(next: File?) {
        stopPreview()
        previewFailed = false
        if (clip != next) clip?.delete()
        clip = next
        error = null
    }

    override fun onCleared() {
        replaceClip(null)
    }
}

@Composable
internal fun RecordingControls(
    submission: RecordingViewModel,
    mic: Microphone,
    busy: Boolean,
    allowed: Boolean,
) {
    androidx.lifecycle.compose.LifecycleResumeEffect(submission) {
        onPauseOrDispose { submission.stopPreview() }
    }
    submission.clip?.let { file ->
        if (!busy && !mic.recording) {
            val duration = remember(file) { lessonClipDuration(file.length()) }
            Text(stringResource(R.string.lesson_clip_ready, duration))
            OutlinedButton(
                onClick = submission::togglePreview,
                modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
            ) {
                Text(stringResource(if (submission.previewing) R.string.lesson_stop_preview else R.string.lesson_preview))
            }
            if (submission.previewFailed) {
                Text(stringResource(R.string.lesson_preview_failed), color = MaterialTheme.colorScheme.error)
            }
        }
    }
    OutlinedButton(
        enabled = !busy && (allowed || mic.recording),
        onClick = {
            submission.stopPreview()
            mic.toggle()
        },
        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
    ) {
        Text(stringResource(when {
            mic.recording -> R.string.lesson_stop
            submission.clip != null -> R.string.lesson_rerecord
            else -> R.string.lesson_record
        }))
    }
}

@Composable
internal fun VoiceRequestControls(
    state: VoiceRequestState,
    mic: Microphone,
    allowed: Boolean,
    submit: () -> Unit,
) {
    RecordingControls(state, mic, state.busy, allowed)
    state.error?.let { Text(stringResource(it), color = MaterialTheme.colorScheme.error) }
    if (state.clip != null && !mic.recording) {
        Button(
            enabled = allowed && !state.busy,
            onClick = submit,
            modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
        ) {
            if (state.busy) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
            else Text(stringResource(if (state.error == R.string.speech_upload_failed)
                R.string.speech_resend else R.string.voice_send_recording))
        }
        TextButton(enabled = !state.busy, onClick = { state.replaceClip(null) }) {
            Text(stringResource(R.string.speech_discard))
        }
    }
}
