package ru.neriva.app.audio

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.concurrent.thread

private val recordingName = Regex("voice--?[0-9]+[.]wav")
internal fun isVoiceCacheFile(name: String) = recordingName.matches(name)

internal fun writeWave(file: File, rate: Int, record: (RandomAccessFile) -> Unit) {
    RandomAccessFile(file, "rw").use { output ->
        output.setLength(0)
        output.seek(44)
        record(output)
        val size = output.length().toInt() - 44
        require(size > 0 && size % 2 == 0)
        // Reject digitally silent recordings before offering to upload them.
        // Do not impose a volume threshold that would exclude a quiet speaker.
        output.seek(44)
        val scan = ByteArray(minOf(size, 8192))
        var offset = 0
        var signal = false
        while (offset < size && !signal) {
            val count = minOf(scan.size, size - offset)
            output.readFully(scan, 0, count)
            signal = (0 until count).any { scan[it] != 0.toByte() }
            offset += count
        }
        require(signal) { "Recording contains no PCM signal" }
        val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
            .put("RIFF".toByteArray()).putInt(size + 36).put("WAVEfmt ".toByteArray())
            .putInt(16).putShort(1).putShort(1).putInt(rate).putInt(rate * 2)
            .putShort(2).putShort(16).put("data".toByteArray()).putInt(size)
        output.seek(0)
        output.write(header.array())
    }
}

class AudioRecorder(private val context: Context) {
    private var device: AudioRecord? = null
    private var writer: Thread? = null
    @Volatile private var running = false
    @Volatile private var completed: File? = null

    @SuppressLint("MissingPermission") // The shared microphone control requests permission on tap.
    fun startRecording() {
        check(device == null)
        val rate = 16000
        val channel = AudioFormat.CHANNEL_IN_MONO
        val format = AudioFormat.ENCODING_PCM_16BIT
        val size = AudioRecord.getMinBufferSize(rate, channel, format)
        check(size > 0)
        val mic = AudioRecord(MediaRecorder.AudioSource.MIC, rate, channel, format, size)
        device = mic
        try {
            check(mic.state == AudioRecord.STATE_INITIALIZED)
            mic.startRecording()
            check(mic.recordingState == AudioRecord.RECORDSTATE_RECORDING)
            running = true
            writer = thread(name = "neriva-voice") {
                var temp: File? = null
                try {
                    val file = File.createTempFile("voice-", ".wav", context.cacheDir)
                    temp = file
                    writeWave(file, rate) { output ->
                        val buffer = ByteArray(size)
                        while (running) {
                            val count = mic.read(buffer, 0, size)
                            if (count > 0) output.write(buffer, 0, count)
                            else if (running) error("Microphone read failed")
                        }
                    }
                    completed = file
                } catch (_: Exception) {
                    temp?.delete()
                }
            }
        } catch (failure: Exception) {
            stopRecording()?.delete()
            throw failure
        }
    }

    fun stopRecording(): File? {
        val mic = device ?: return null
        running = false
        runCatching { mic.stop() }
        try {
            writer?.join()
        } finally {
            mic.release()
            device = null
            writer = null
        }
        return completed.also { completed = null }
    }
}
