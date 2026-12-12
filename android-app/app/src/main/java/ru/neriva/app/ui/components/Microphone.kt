package ru.neriva.app.ui.components

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LifecycleStartEffect
import kotlinx.coroutines.*
import ru.neriva.app.R
import ru.neriva.app.audio.AudioRecorder
import java.io.File

internal class Microphone(val recording: Boolean, val toggle: () -> Unit)

@Composable
internal fun rememberMicrophone(onError: (Int) -> Unit, onRecorded: (File) -> Unit): Microphone {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val error by rememberUpdatedState(onError)
    val ready by rememberUpdatedState(onRecorded)
    var recorder by remember { mutableStateOf<AudioRecorder?>(null) }
    var stopping by remember { mutableStateOf(false) }
    var visible by remember { mutableStateOf(false) }

    fun finish(send: Boolean) {
        val mic = recorder ?: return
        recorder = null
        stopping = true
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            var file: File? = null
            try {
                withContext(NonCancellable + Dispatchers.IO) { file = mic.stopRecording() }
                if (send && visible && isActive) {
                    val recording = file
                    if (recording == null) error(R.string.speech_record_failed)
                    else {
                        ready(recording)
                        file = null
                    }
                }
            } finally {
                file?.delete()
                stopping = false
            }
        }
    }

    LifecycleStartEffect(Unit) {
        visible = true
        onStopOrDispose {
            visible = false
            finish(false)
        }
    }
    LaunchedEffect(recorder) {
        if (recorder != null) {
            // 13 min at 16 kHz mono PCM16 stays just below the server limit of 24 MiB.
            delay(13 * 60_000L)
            finish(false)
            error(R.string.speech_too_long)
        }
    }

    fun start() {
        if (recorder != null || stopping || !visible) return
        try {
            recorder = AudioRecorder(context.applicationContext).apply { startRecording() }
        } catch (_: Exception) {
            error(R.string.speech_record_failed)
        }
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        if (it) start() else error(R.string.speech_permission)
    }
    return Microphone(recorder != null || stopping) {
        when {
            stopping -> Unit
            recorder != null -> finish(true)
            context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED -> start()
            else -> permission.launch(Manifest.permission.RECORD_AUDIO)
        }
    }
}
