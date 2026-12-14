package ru.neriva.app.ui.screens

import android.media.MediaPlayer
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewModelScope
import androidx.navigation.NavHostController
import kotlinx.coroutines.*
import retrofit2.HttpException
import ru.neriva.app.NERIVAApp
import ru.neriva.app.R
import ru.neriva.app.data.api.SpeechAttempt
import ru.neriva.app.data.api.SpeechProfile
import ru.neriva.app.data.repo.PracticeRepository
import ru.neriva.app.ui.components.rememberMicrophone
import java.io.File

internal class SpeechViewModel : RecordingViewModel() {
    private val repo by lazy { PracticeRepository(NERIVAApp.instance.apiClient) }
    var progress by mutableStateOf(SpeechProgress(""))
        private set
    var phrase by mutableStateOf("")
        private set
    var profile by mutableStateOf<SpeechProfile?>(null)
        private set

    fun sampleReceived() {
        profile = profile?.afterSample()
    }

    fun select(target: String) {
        if (clip != null) return
        progress = SpeechProgress(target)
        error = null
    }

    fun useCorrection(target: String): Boolean {
        if (phrase.isNotEmpty() || target.isBlank()) return false
        phrase = target
        select(target)
        return true
    }

    fun loadBudget() = request {
        profile = NERIVAApp.instance.apiClient.speechBudget().user
    }

    fun next(shadowing: Boolean) = request {
        if (clip != null) return@request
        val task = repo.startSpeech(phrase, shadowing)
        require(task.target.isNotBlank())
        phrase = task.target
        profile = task.user
        select(phrase)
    }

    fun submitRecording(shadowing: Boolean) {
        if (clip == null || profile?.canRecord == false) return
        request { checkDraft(shadowing, repo::checkSpeech) }
    }

    internal suspend fun checkDraft(
        shadowing: Boolean,
        send: suspend (File, String, Boolean) -> SpeechAttempt,
    ) {
        val file = clip ?: return
        stopPreview()
        if (!withContext(Dispatchers.IO) { file.hasAudio() }) {
            error = R.string.speech_unclear
            return
        }
        val result = send(file, progress.target, shadowing)
        profile = result.user ?: profile
        progress = progress.accept(result)
        replaceClip(null)
    }

    private fun request(action: suspend () -> Unit) {
        if (busy) return
        busy = true
        error = null
        viewModelScope.launch {
            try {
                action()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (e: Exception) {
                error = when ((e as? HttpException)?.code()) {
                    402 -> R.string.speech_premium
                    429 -> R.string.speech_limit
                    else -> if (clip != null) R.string.speech_upload_failed else R.string.request_failed
                }
            } finally {
                busy = false
            }
        }
    }
}

@Composable
fun PronunciationScreen(navController: NavHostController) = SpeechScreen(navController, false)

@Composable
fun ShadowingScreen(navController: NavHostController) = SpeechScreen(navController, true)

internal const val LESSON_CORRECTION_ROUTE = "lesson-pronunciation"
internal const val PRACTICE_PRONUNCIATION_ROUTE = "practice-pronunciation"
private const val FEEDBACK_TARGET_KEY = "lesson-correction"

internal fun NavHostController.openPronunciation(target: String, route: String) {
    val entry = currentBackStackEntry ?: return
    if (entry.destination.route == route) return
    entry.savedStateHandle[FEEDBACK_TARGET_KEY] = target
    navigate(route) { launchSingleTop = true }
}

@Composable
internal fun FeedbackPronunciationScreen(navController: NavHostController, returnLabel: Int) {
    val target = remember(navController) {
        navController.previousBackStackEntry?.savedStateHandle?.get<String>(FEEDBACK_TARGET_KEY)
    }
    if (target.isNullOrBlank()) {
        LaunchedEffect(Unit) { navController.popBackStack() }
        return
    }
    SpeechScreen(navController, shadowing = false, correction = target, returnLabel = returnLabel)
}

@Composable
private fun SpeechScreen(
    navController: NavHostController,
    shadowing: Boolean,
    correction: String? = null,
    returnLabel: Int = R.string.back,
) {
    val vm: SpeechViewModel = viewModel()
    val scope = rememberCoroutineScope()
    val state = vm.progress
    var playback by remember { mutableStateOf<Job?>(null) }
    val mic = rememberMicrophone({ vm.error = it }, vm::replaceClip)
    val ready = !mic.recording && !vm.busy && playback == null
    val showFeedback = !mic.recording && vm.clip == null
    val canSwitch = ready && showFeedback
    val available = vm.profile?.canRecord != false
    val scroll = rememberScrollState()
    LifecycleStartEffect(Unit) {
        onStopOrDispose { playback?.cancel() }
    }
    LaunchedEffect(correction) {
        if (correction != null) {
            if (vm.useCorrection(correction)) vm.loadBudget()
        } else if (vm.phrase.isBlank() && vm.error == null) {
            vm.next(shadowing)
        }
    }
    LaunchedEffect(state.target) { scroll.scrollTo(0) }

    ScreenScaffold(stringResource(if (shadowing) R.string.shadowing else R.string.pronunciation), navController) { padding ->
        Column(
            Modifier.padding(padding).fillMaxSize().verticalScroll(scroll).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (state.target.isNotBlank()) {
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text(stringResource(R.string.pronunciation_target), style = MaterialTheme.typography.labelLarge)
                        Text(state.target, style = MaterialTheme.typography.headlineSmall)
                        OutlinedButton(
                            enabled = (ready && available && !vm.previewing) || playback != null,
                            onClick = {
                                if (playback != null) playback?.cancel()
                                else {
                                    vm.error = null
                                    playback = scope.launch(start = CoroutineStart.LAZY) {
                                        try {
                                            playExample(state.target, vm.profile?.language.orEmpty(), vm::sampleReceived)
                                        } catch (cancelled: CancellationException) {
                                            throw cancelled
                                        } catch (e: Exception) {
                                            vm.error = if ((e as? HttpException)?.code() == 402)
                                                R.string.speech_premium else R.string.speech_play_failed
                                        } finally {
                                            playback = null
                                        }
                                    }
                                    playback?.start()
                                }
                            },
                        ) {
                            Text(stringResource(if (playback == null) R.string.spoken_model else R.string.speech_stop_sample))
                        }
                    }
                }
                VoiceAllowance(vm.profile)
                if (available) Text(stringResource(R.string.speech_sample_cost), style = MaterialTheme.typography.bodySmall)
                RecordingControls(vm, mic, vm.busy || playback != null, available)
                if (vm.clip != null && !mic.recording) {
                    Button(
                        enabled = ready && available,
                        onClick = { vm.submitRecording(shadowing) },
                        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                    ) {
                        Text(stringResource(when {
                            vm.busy -> R.string.lesson_checking
                            vm.error == R.string.speech_upload_failed -> R.string.speech_resend
                            else -> R.string.lesson_send_audio
                        }))
                    }
                    TextButton(enabled = ready, onClick = { vm.replaceClip(null) }) {
                        Text(stringResource(R.string.speech_discard))
                    }
                }
            }
            if (vm.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            vm.error?.let { Text(stringResource(it), color = MaterialTheme.colorScheme.error) }
            if (showFeedback && state.retry) Text(stringResource(R.string.speech_unclear), Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            if (showFeedback && state.report != null) SpeechResult(state, canSwitch, shadowing, vm::select)
            if (showFeedback && state.target != vm.phrase) {
                OutlinedButton(enabled = canSwitch, onClick = { vm.select(vm.phrase) }) {
                    Text(stringResource(R.string.speech_full_phrase))
                }
            }
            if (correction != null) {
                TextButton(enabled = ready, onClick = { navController.popBackStack() }) {
                    Text(stringResource(returnLabel))
                }
            } else {
                TextButton(enabled = canSwitch, onClick = { vm.next(shadowing) }) {
                    Text(stringResource(if (vm.phrase.isBlank()) R.string.retry else R.string.next_phrase))
                }
            }
        }
    }
}

@Composable
private fun SpeechResult(state: SpeechProgress, ready: Boolean, shadowing: Boolean, select: (String) -> Unit) {
    val report = state.report ?: return
    val issue = report.focus
    Surface(shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.secondaryContainer) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("${report.score} / 100", Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                style = MaterialTheme.typography.headlineMedium)
            state.delta?.let { Text(stringResource(R.string.speech_delta, it)) }
            if (state.bonusXp > 0) Text("+${state.bonusXp} XP")
            state.transcript?.takeIf { it.isNotBlank() }?.let { Text(stringResource(R.string.speech_heard, it)) }
            report.feedback?.takeIf { it.isNotBlank() }?.let { Text(it) }
            if (issue != null) {
                HorizontalDivider()
                Text(issue.word, style = MaterialTheme.typography.titleLarge)
                issue.expected?.let { Text(stringResource(R.string.speech_expected, it)) }
                issue.heard?.let { Text(stringResource(R.string.speech_heard, it)) }
            }
            (listOfNotNull(issue?.tip) + report.tips).filter { it.isNotBlank() && it != report.feedback }
                .distinct().take(2).forEach { Text(it) }
            if (!shadowing && issue != null && issue.word.trim() != state.target) {
                OutlinedButton(enabled = ready, onClick = { select(issue.word.trim()) }) {
                    Text(stringResource(R.string.speech_repeat_word, issue.word))
                }
            }
        }
    }
}

private suspend fun playExample(target: String, language: String, onReceived: () -> Unit) {
    val app = NERIVAApp.instance
    val audio = app.apiClient.speechSample(mapOf("text" to target, "target_language" to language))
    onReceived()
    val file = File.createTempFile("tts", ".audio", app.cacheDir)
    val player = MediaPlayer()
    try {
        withContext(Dispatchers.IO) {
            audio.byteStream().use { input -> file.outputStream().use { input.copyTo(it) } }
        }
        val finished = CompletableDeferred<Unit>()
        player.setOnPreparedListener {
            try {
                it.start()
            } catch (failure: IllegalStateException) {
                finished.completeExceptionally(failure)
            }
        }
        player.setOnCompletionListener { finished.complete(Unit) }
        player.setOnErrorListener { _, _, _ ->
            finished.completeExceptionally(IllegalStateException("Playback failed"))
            true
        }
        player.setDataSource(file.absolutePath)
        player.prepareAsync()
        finished.await()
    } finally {
        player.release()
        audio.close()
        file.delete()
    }
}
