package ru.neriva.app.ui.screens

import android.media.AudioAttributes
import android.media.MediaPlayer
import java.io.File

// AudioRecorder writes a 44-byte header, then 16 kHz mono PCM16.
internal fun lessonClipDuration(bytes: Long): String {
    val seconds = ((bytes - 44).coerceAtLeast(0) + 31_999) / 32_000
    return (seconds / 60).toString() + ":" + (seconds % 60).toString().padStart(2, '0')
}

internal interface ClipPlayback {
    fun play(file: File, finished: (Boolean) -> Unit)
    fun stop()
}

internal class LessonClipPlayer : ClipPlayback {
    private var current: MediaPlayer? = null

    override fun play(file: File, finished: (Boolean) -> Unit) {
        stop()
        try {
            val player = MediaPlayer()
            current = player
            player.setAudioAttributes(
                AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .build(),
            )
            file.inputStream().use { player.setDataSource(it.fd) }
            player.setOnCompletionListener { if (current === it) finished(true) }
            player.setOnErrorListener { source, _, _ ->
                if (current === source) finished(false)
                true
            }
            player.setOnPreparedListener {
                if (current === it) {
                    try {
                        it.start()
                    } catch (_: IllegalStateException) {
                        finished(false)
                    }
                }
            }
            player.prepareAsync()
        } catch (_: Exception) {
            finished(false)
        }
    }

    override fun stop() {
        val player = current ?: return
        current = null
        player.release()
    }
}
