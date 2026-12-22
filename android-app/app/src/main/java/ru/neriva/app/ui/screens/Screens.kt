package ru.neriva.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.runtime.saveable.rememberSaveable
import android.app.Activity
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException
import ru.neriva.app.data.repo.PhrasebookActor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody
import ru.neriva.app.LanguageManager
import ru.neriva.app.NERIVAApp
import ru.neriva.app.R
import ru.neriva.app.data.api.*
import ru.neriva.app.data.model.*

// ---- Shared helpers ----

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ScreenScaffold(
    title: String,
    navController: androidx.navigation.NavHostController,
    onBack: () -> Unit = { navController.popBackStack() },
    content: @Composable (PaddingValues) -> Unit
) {
    val colors = MaterialTheme.colorScheme
    Scaffold(
        containerColor = colors.background,
        topBar = {
            TopAppBar(
                title = { Text(title, style = MaterialTheme.typography.headlineSmall) },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
                navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, ru.neriva.app.NERIVAApp.instance.getString(R.string.back)) } }
            )
        }
    ) { padding ->
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            Box(Modifier.widthIn(max = 840.dp).fillMaxWidth()) {
                content(padding)
            }
        }
    }
}

@Composable
private fun LoadingBox() {
    Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator() }
}

// ---- Lesson ----

@Composable
fun LessonScreen(navController: androidx.navigation.NavHostController) {
    val app = NERIVAApp.instance
    val repo = remember { ru.neriva.app.data.repo.PracticeRepository(app.apiClient) }
    val submission: LessonSubmission = androidx.lifecycle.viewmodel.compose.viewModel()
    val currentOwner by app.study.owners.collectAsState()
    val retryActor by app.phrasebookAccounts.active.collectAsState()
    val retryLanguageGeneration by LanguageManager.languageGeneration.collectAsState()
    val retrySession = remember { LessonTextRetrySession() }
    val retryScope = rememberCoroutineScope()
    val retryContext = LocalContext.current
    DisposableEffect(retrySession) { onDispose { retrySession.dispose() } }
    var voiceMode by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
    var notePhrase by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf<String?>(null) }
    var correction by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf<String?>(null) }
    var spoken by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf<String?>(null) }
    val lessonId = androidx.compose.runtime.saveable.rememberSaveable { java.util.UUID.randomUUID().toString() }
    var lessonOwner by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf<String?>(null) }
    var textCorrection by rememberSaveable(lessonId, lessonOwner, stateSaver = LessonTextCorrectionSaver) {
        mutableStateOf<LessonTextCorrection?>(null)
    }
    var textPractice by rememberSaveable(lessonId, lessonOwner, stateSaver = LessonTextPracticeSaver) {
        mutableStateOf(LessonTextPractice())
    }
    var serverAttemptId by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf<String?>(null) }
    var task by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf<String?>(null) }
    var instruction by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf<String?>(null) }
    var feedback by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf<String?>(null) }
    var answer by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf("") }
    var loading by remember { mutableStateOf(true) }
    var failed by remember { mutableStateOf(false) }
    var attempt by remember { mutableIntStateOf(0) }

    fun currentRetryScope(
        actor: PhrasebookActor? = app.phrasebookAccounts.active.value,
        languageGeneration: Long = LanguageManager.languageGeneration.value,
    ): LessonTextRetryScope? {
        val owner = lessonOwner ?: return null
        val serverAttempt = serverAttemptId ?: return null
        if (actor == null || actor !== app.phrasebookAccounts.active.value ||
            languageGeneration != LanguageManager.languageGeneration.value ||
            owner != app.study.owner || owner != actor.cacheOwner || app.phrasebookCookie() != actor.cookie
        ) return null
        return LessonTextRetryScope(
            actor, lessonId, serverAttempt,
            LanguageManager.getLearningLanguage(retryContext),
            LanguageManager.getInterfaceLanguage(retryContext),
            languageGeneration,
        )
    }

    val renderedRetryScope = currentRetryScope(retryActor, retryLanguageGeneration)
    LaunchedEffect(renderedRetryScope, retrySession.offer) {
        retrySession.reconcile(currentRetryScope())
        while (true) {
            val until = retrySession.active(currentRetryScope())?.expiresAt ?: break
            val remaining = java.time.Duration.between(java.time.Instant.now(), until).toMillis()
            kotlinx.coroutines.delay((remaining + 1L).coerceAtLeast(1L))
            retrySession.reconcile(currentRetryScope())
        }
    }

    LaunchedEffect(attempt) {
        if (task != null) {
            loading = false
            return@LaunchedEffect
        }
        loading = true
        failed = false
        try {
            val actor = app.phrasebookAccounts.active.value
            val owner = app.study.owner
            val cookie = app.phrasebookCookie()
            val result = repo.startLesson()
            val confirmedOwner = app.study.owner
            if (actor !== app.phrasebookAccounts.active.value || cookie != app.phrasebookCookie() ||
                owner != confirmedOwner
            ) return@LaunchedEffect
            serverAttemptId = result.lessonAttemptId?.takeIf { id ->
                id.length == 32 && id.all { it in '0'..'9' || it in 'a'..'f' }
            }
            task = requireNotNull(result.lesson?.takeIf { it.isNotBlank() })
            instruction = result.instruction
            if (confirmedOwner != null) {
                lessonOwner = confirmedOwner
                runCatching { app.study.update(confirmedOwner) { it.beginLesson(lessonId, task) } }
                    .onSuccess { app.syncStudyEvents() }
            }
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (_: Exception) {
            failed = true
        } finally {
            loading = false
        }
    }

    LaunchedEffect(submission.result) {
        val result = submission.result ?: return@LaunchedEffect
        if (feedback != null || (lessonOwner != null && lessonOwner != app.study.owner)) return@LaunchedEffect
        if (!submission.fromVoice && lessonOwner != null) {
            textCorrection = LessonTextCorrection.find(answer, result.mistakes)
        }
        notePhrase = result.correctionAudioText
        correction = result.practiceTarget()
        feedback = result.feedback
        if (submission.fromVoice) spoken = result.transcript.orEmpty()
        lessonOwner?.let { owner ->
            runCatching { app.study.update(owner) { it.finishLesson(lessonId, feedback, submission.fromVoice) } }
                .onSuccess { app.syncStudyEvents() }
        }
    }

    val sameLessonOwner = lessonOwner != null && lessonOwner == currentOwner
    val showTextCorrection = sameLessonOwner && spoken == null && feedback != null && textCorrection != null
    val inTextPractice = showTextCorrection && textPractice.isOpen
    val onBack: () -> Unit = {
        if (inTextPractice) {
            retrySession.discardResult()
            textPractice = textPractice.close()
        } else navController.popBackStack()
    }
    BackHandler(enabled = inTextPractice, onBack = onBack)
    ScreenScaffold(stringResource(R.string.new_lesson), navController, onBack = onBack) { padding ->
        if (lessonOwner != null && !sameLessonOwner) return@ScreenScaffold
        Column(
            Modifier.padding(padding).fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
            task?.let {
                Surface(shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.surface) {
                    Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text(it, style = MaterialTheme.typography.titleMedium)
                        instruction?.takeIf(String::isNotBlank)?.let { hint ->
                            Text(hint, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            if (failed) {
                Text(stringResource(if (task == null) R.string.tutor_start_failed else R.string.today_check_failed),
                    color = MaterialTheme.colorScheme.error)
                if (task == null) OutlinedButton(onClick = { attempt++ }) { Text(stringResource(R.string.retry)) }
            }
            if (task != null && feedback == null) {
                val busy = submission.busy || submission.result != null
                val profile by key(submission.error) { rememberVoiceProfile(voiceMode && !busy) }
                val mic = ru.neriva.app.ui.components.rememberMicrophone(
                    onError = { submission.error = it },
                    onRecorded = submission::replaceClip,
                )
                val allowed = profile?.canRecord != false
                if (voiceMode) {
                    if (!busy) VoiceAllowance(profile)
                    RecordingControls(submission, mic, busy, allowed)
                } else {
                    OutlinedTextField(
                        value = answer, onValueChange = { answer = it }, enabled = !busy,
                        label = { Text(stringResource(R.string.lesson_answer)) },
                        modifier = Modifier.fillMaxWidth(), minLines = 3,
                    )
                }
                submission.error?.let { Text(stringResource(it), color = MaterialTheme.colorScheme.error) }
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                Button(
                    onClick = {
                        val text = answer.trim()
                        val lessonAttempt = serverAttemptId
                        if (lessonOwner != null && lessonOwner != app.study.owner) return@Button
                        val retryScopeAtSubmit = currentRetryScope()
                        submission.submit { file ->
                            if (file != null) repo.answerLesson(file, lessonAttempt)
                            else repo.answerLesson(text, lessonAttempt).also { response ->
                                retrySession.offer(response, retryScopeAtSubmit, currentRetryScope())
                            }
                        }
                    },
                    enabled = !busy && !mic.recording && (if (voiceMode)
                        submission.clip != null && (allowed || (serverAttemptId != null && submission.canReplayClip))
                        else answer.isNotBlank()),

                    modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                ) {
                    Text(stringResource(when {
                        busy -> R.string.lesson_checking
                        voiceMode -> R.string.lesson_send_audio
                        else -> R.string.send
                    }))
                }
                TextButton(
                    enabled = !busy && !mic.recording,
                    onClick = {
                        submission.replaceClip(null)
                        voiceMode = !voiceMode
                    },
                ) {
                    Text(stringResource(when {
                        !voiceMode -> R.string.lesson_use_voice
                        submission.clip != null -> R.string.lesson_discard
                        else -> R.string.lesson_use_text
                    }))
                }
            }
            feedback?.let {
                val primaryCorrection = textCorrection.takeIf { showTextCorrection }
                if (primaryCorrection != null) {
                    val check = retrySession.active(renderedRetryScope)?.let { offer ->
                        LessonTextRetryUi(
                            instruction = offer.instruction,
                            busy = retrySession.busy,
                            failed = retrySession.failed,
                            result = retrySession.result,
                            onCheck = { draft ->
                                retryScope.launch {
                                    retrySession.check(draft, { currentRetryScope() }, app.lessonTextRetryApi::check)
                                }
                            },
                            enrollment = retrySession.enrollment.let { enrollment ->
                                if (enrollment.active(renderedRetryScope) == null && enrollment.scheduledAt == null) null
                                else LessonTextTransferEnrollmentUi(
                                    dueAt = enrollment.scheduledAt,
                                    busy = enrollment.busy,
                                    failed = enrollment.failed,
                                    onEnroll = {
                                        retryScope.launch {
                                            enrollment.enroll({ currentRetryScope() }, app.lessonTextRetryApi::enrollTransfer)
                                        }
                                    },
                                )
                            },
                        )
                    }
                    LessonTextCorrectionCard(answer, it, primaryCorrection, textPractice, check) { state ->
                        if (!state.isOpen || state.draft != textPractice.draft) retrySession.discardResult()
                        textPractice = state
                    }
                } else {
                    if (spoken == null) Text(answer, style = MaterialTheme.typography.bodyLarge)
                    else spoken?.takeIf(String::isNotBlank)?.let { transcript ->
                        Text(stringResource(R.string.speech_heard, transcript), style = MaterialTheme.typography.bodyLarge)
                    }
                    Text(stringResource(R.string.lesson_feedback), style = MaterialTheme.typography.titleLarge)
                    Text(it)
                }
                PhraseNoteButton(noteSuggestions(notePhrase), "lesson")
                correction?.let { target ->
                    OutlinedButton(
                        onClick = { navController.openPronunciation(target, LESSON_CORRECTION_ROUTE) },
                        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                    ) { Text(stringResource(R.string.lesson_practice_correction)) }
                }
                Button(
                    onClick = { navController.popBackStack("home", false) },
                    modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                ) { Text(stringResource(R.string.today)) }
            }
        }
    }
}

// ---- Onboarding ----

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OnboardingScreen(onComplete: () -> Unit) {
    val app = NERIVAApp.instance
    val scope = rememberCoroutineScope()
    var learningLang by remember { mutableStateOf("en") }
    var level by remember { mutableStateOf("A1") }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Scaffold(topBar = { CenterAlignedTopAppBar(title = { Text(stringResource(R.string.auth_finish_account)) }) }) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().padding(24.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(stringResource(R.string.learning_language), style = MaterialTheme.typography.titleMedium)
            val langs = listOf("en", "es", "de", "fr", "it", "zh", "ja", "ko")
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                langs.forEach { l ->
                    FilterChip(selected = learningLang == l, onClick = { learningLang = l }, label = { Text(l.uppercase()) })
                }
            }
            Text(stringResource(R.string.level_label), style = MaterialTheme.typography.titleMedium)
            val levels = listOf("A1", "A2", "B1", "B2", "C1", "C2")
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                levels.forEach { lv ->
                    FilterChip(selected = level == lv, onClick = { level = lv }, label = { Text(lv) })
                }
            }
            error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            Button(
                onClick = {
                    scope.launch {
                        loading = true; error = null
                        try { app.sessionRepo.updateSettings(learningLanguage = learningLang, level = level); onComplete() }
                        catch (e: Exception) { error = e.message } finally { loading = false }
                    }
                },
                enabled = !loading,
                modifier = Modifier.fillMaxWidth()
            ) { if (loading) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Text(stringResource(R.string.start)) }
        }
    }
}

// ---- Word Game ----

@Composable
fun WordGameScreen(navController: androidx.navigation.NavHostController) {
    val app = NERIVAApp.instance
    val repo = remember { ru.neriva.app.data.repo.VocabularyRepository(app.apiClient) }
    val scope = rememberCoroutineScope()
    var challenge by remember { mutableStateOf<WordChallenge?>(null) }
    var result by remember { mutableStateOf<String?>(null) }
    var xp by remember { mutableIntStateOf(0) }
    var loading by remember { mutableStateOf(true) }
    LaunchedEffect(Unit) { try { challenge = repo.nextGame() } catch (_: Exception) {} finally { loading = false } }

    ScreenScaffold(stringResource(R.string.word_game), navController) { padding ->
        Box(Modifier.padding(padding).fillMaxSize().padding(16.dp)) {
            if (loading) CircularProgressIndicator(Modifier.align(Alignment.Center))
            else challenge?.let { ch ->
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(ch.prompt ?: ch.word ?: "", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    ch.context?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    result?.let { Text(it, color = if (it.startsWith(ru.neriva.app.NERIVAApp.instance.getString(R.string.correct))) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.error) }
                    if (xp > 0) Text("Total: +$xp XP", color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(8.dp))
                    ch.options.forEach { opt ->
                        Button(
                            onClick = {
                                scope.launch {
                                    loading = true; result = null
                                    try {
                                        val resp = repo.answerGame(opt.text, wordId = ch.wordId)
                                        result = if (resp.correct) "Correct! +${resp.xp ?: 10} XP" else "Wrong: ${resp.correctAnswer ?: ""}"
                                        if (resp.correct) xp += resp.xp ?: 10
                                    } catch (_: Exception) {} finally { loading = false }
                                }
                            },
                            enabled = !loading,
                            modifier = Modifier.fillMaxWidth()
                        ) { Text(opt.text) }
                    }
                }
            }
        }
    }
}

// ---- Spelling ----

@Composable
fun SpellingScreen(navController: androidx.navigation.NavHostController) {
    val app = NERIVAApp.instance
    val repo = remember { ru.neriva.app.data.repo.VocabularyRepository(app.apiClient) }
    var ch by remember { mutableStateOf<SpellingChallenge?>(null) }
    var answer by remember { mutableStateOf("") }
    var result by remember { mutableStateOf<String?>(null) }
    var attempts by remember { mutableIntStateOf(0) }
    var hint by remember { mutableStateOf<String?>(null) }
    var showHint by remember { mutableStateOf(false) }
    var gaveUp by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(true) }
    var xp by remember { mutableIntStateOf(0) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) { try { ch = repo.startSpelling() } catch (_: Exception) {} finally { loading = false } }

    ScreenScaffold(stringResource(R.string.spelling), navController) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (loading) { CircularProgressIndicator(); return@Column }
            ch?.let { c ->
                Text(c.prompt ?: c.message ?: "", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                c.context?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                if (attempts > 0) Text("Attempts: $attempts", style = MaterialTheme.typography.bodySmall)
                result?.let { Text(it, color = if (it?.startsWith(ru.neriva.app.NERIVAApp.instance.getString(R.string.correct)) == true) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.error) }
                if (xp > 0) Text("+$xp XP", color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                if (showHint && !gaveUp) {
                    Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.tertiaryContainer)) {
                        Text("Hint: starts with '${c.wordId?.firstOrNull() ?: "?"}'  (${c.wordId?.length ?: 0} letters)", modifier = Modifier.padding(12.dp))
                    }
                }
                if (gaveUp) {
                    Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) {
                        Text("Answer: ${c.wordId ?: ""}", modifier = Modifier.padding(12.dp), fontWeight = FontWeight.Bold)
                    }
                }
                Spacer(Modifier.weight(1f))
                OutlinedTextField(value = answer, onValueChange = { answer = it }, label = { Text(stringResource(R.string.start_spelling)) }, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = {
                        scope.launch {
                            loading = true; attempts++
                            try {
                                val r = repo.answerSpelling(answer, wordId = c.wordId)
                                if (r.correct) {
                                    result = "Correct! +${r.xp ?: 7} XP"
                                    xp += r.xp ?: 7
                                } else {
                                    result = "Wrong: ${r.correctAnswer ?: ""}"
                                }
                                answer = ""
                            } catch (_: Exception) {} finally { loading = false }
                        }
                    }, enabled = !loading && answer.isNotBlank() && !gaveUp, modifier = Modifier.weight(1f)) { Text(stringResource(R.string.check)) }
                    if (!showHint && !gaveUp) {
                        OutlinedButton(onClick = { showHint = true }) { Text(stringResource(R.string.spelling_hint)) }
                    }
                    if (!gaveUp && attempts >= 2) {
                        OutlinedButton(onClick = { gaveUp = true; result = "The word was: ${c.wordId ?: ""}" }) { Text(stringResource(R.string.give_up)) }
                    }
                }
            }
        }
    }
}

// ---- Vocabulary ----

@Composable
fun VocabularyScreen(navController: androidx.navigation.NavHostController) {
    val app = NERIVAApp.instance
    val repo = remember { ru.neriva.app.data.repo.VocabularyRepository(app.apiClient) }
    val scope = rememberCoroutineScope()
    var words by remember { mutableStateOf<List<VocabularyItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var reportTarget by remember { mutableStateOf<VocabularyItem?>(null) }
    var reportPending by remember { mutableStateOf(false) }
    var reportError by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) { try { words = repo.getList(0).items ?: emptyList() } catch (_: Exception) {} finally { loading = false } }

    reportTarget?.let { word ->
        ru.neriva.app.ui.components.WordReportDialog(
            word = word.word,
            translation = word.translation ?: "",
            pending = reportPending,
            error = reportError,
            onDismiss = {
                reportTarget = null
                reportError = null
            },
            onSubmit = { comment ->
                reportPending = true
                reportError = null
                scope.launch {
                    try {
                        // Report via word id if available; otherwise send word as id.
                        val wid = (word as? ru.neriva.app.data.model.VocabularyItem)?.id ?: word.word
                        repo.reportWord(wid)
                        reportTarget = null
                    } catch (e: Exception) {
                        reportError = e.message ?: ru.neriva.app.NERIVAApp.instance.getString(R.string.request_failed)
                    } finally { reportPending = false }
                }
            },
        )
    }

    ScreenScaffold(stringResource(R.string.vocabulary), navController) { padding ->
        if (loading) { Box(Modifier.padding(padding).fillMaxSize(), Alignment.Center) { CircularProgressIndicator() } }
        else LazyColumn(Modifier.padding(padding).fillMaxSize().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(vertical = 16.dp)) {
            if (words.isNotEmpty()) item { WordCardExport(repo) }
            items(words) { w ->
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(w.word, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                            IconButton(onClick = { reportTarget = w }) {
                                Icon(Icons.Default.ReportProblem, contentDescription = ru.neriva.app.NERIVAApp.instance.getString(R.string.ai_tutor_word_report_button), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        w.translation?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
                        w.example?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    }
                }
            }
        }
    }
}

// ---- Phrasebook ----

@Composable
fun PhrasebookScreen(navController: androidx.navigation.NavHostController) {
    val actor by NERIVAApp.instance.phrasebookAccounts.active.collectAsState()
    val active = actor
    if (active == null) {
        ScreenScaffold(stringResource(R.string.phrasebook), navController) { padding ->
            Text(stringResource(R.string.request_failed), Modifier.padding(padding).padding(16.dp))
        }
        return
    }
    key(active) { ProfileNotes(navController, active) }
}

@Composable
private fun ProfileNotes(navController: androidx.navigation.NavHostController, actor: PhrasebookActor) {
    val app = NERIVAApp.instance
    val scope = rememberCoroutineScope()
    val phrases by remember(app, actor) { app.phrasebookRepo.observeAll(actor) }.collectAsState(initial = emptyList())
    var phrase by remember { mutableStateOf("") }
    var translation by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(true) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun refresh() {
        scope.launch {
            loading = true
            error = null
            try {
                app.phrasebookRepo.refresh(actor)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (e: Exception) {
                error = e.message ?: ru.neriva.app.NERIVAApp.instance.getString(R.string.request_failed)
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(Unit) { refresh() }

    ScreenScaffold(stringResource(R.string.phrasebook), navController) { padding ->
        LazyColumn(
            Modifier.padding(padding).fillMaxSize().padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            contentPadding = PaddingValues(vertical = 16.dp),
        ) {
            item {
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(stringResource(R.string.add_sample), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        OutlinedTextField(
                            value = phrase,
                            onValueChange = { phrase = it },
                            label = { Text(stringResource(R.string.phrasebook_phrase_placeholder)) },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true,
                        )
                        OutlinedTextField(
                            value = translation,
                            onValueChange = { translation = it },
                            label = { Text(stringResource(R.string.phrasebook_note_placeholder)) },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true,
                        )
                        OutlinedTextField(
                            value = note,
                            onValueChange = { note = it },
                            label = { Text(stringResource(R.string.phrasebook)) },
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Button(
                            onClick = {
                                scope.launch {
                                    saving = true
                                    error = null
                                    try {
                                        app.phrasebookRepo.save(
                                            phrase = phrase.trim(),
                                            translation = translation.trim().ifBlank { null },
                                            note = note.trim().ifBlank { null },
                                            source = "manual",
                                            actor = actor,
                                            language = ru.neriva.app.LanguageManager.getLearningLanguage(NERIVAApp.context()),
                                        )
                                        phrase = ""
                                        translation = ""
                                        note = ""
                                    } catch (cancelled: CancellationException) {
                                        throw cancelled
                                    } catch (e: Exception) {
                                        error = e.message ?: ru.neriva.app.NERIVAApp.instance.getString(R.string.request_failed)
                                    } finally {
                                        saving = false
                                    }
                                }
                            },
                            enabled = phrase.isNotBlank() && !saving,
                            modifier = Modifier.fillMaxWidth(),
                        ) { Text(if (saving) ru.neriva.app.NERIVAApp.instance.getString(R.string.save_to_phrasebook) else ru.neriva.app.NERIVAApp.instance.getString(R.string.save_to_phrasebook)) }
                    }
                }
            }
            if (loading && phrases.isEmpty()) {
                item { Box(Modifier.fillMaxWidth().padding(24.dp), Alignment.Center) { CircularProgressIndicator() } }
            }
            error?.let { message ->
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) {
                        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(message, color = MaterialTheme.colorScheme.onErrorContainer, modifier = Modifier.weight(1f))
                            TextButton(onClick = ::refresh) { Text(stringResource(R.string.retry)) }
                        }
                    }
                }
            }
            item {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text(stringResource(R.string.saved_phrases), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    TextButton(onClick = ::refresh, enabled = !loading) { Text(stringResource(R.string.refresh)) }
                }
            }
            if (!loading && phrases.isEmpty()) {
                item { Text(stringResource(R.string.empty_phrasebook), color = MaterialTheme.colorScheme.onSurfaceVariant) }
            }
            items(phrases, key = { it.id }) { item ->
                Card(Modifier.fillMaxWidth()) {
                    Row(Modifier.padding(12.dp), verticalAlignment = Alignment.Top) {
                        Column(Modifier.weight(1f)) {
                            Text(item.phrase, fontWeight = FontWeight.SemiBold)
                            item.translation?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
                            item.note?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                        }
                        IconButton(
                            onClick = {
                                scope.launch {
                                    saving = true
                                    error = null
                                    try {
                                        app.phrasebookRepo.delete(item.id, actor)
                                    } catch (cancelled: CancellationException) {
                                        throw cancelled
                                    } catch (e: Exception) {
                                        error = e.message ?: ru.neriva.app.NERIVAApp.instance.getString(R.string.request_failed)
                                    } finally {
                                        saving = false
                                    }
                                }
                            },
                            enabled = !saving,
                        ) { Icon(Icons.Default.Delete, contentDescription = ru.neriva.app.NERIVAApp.instance.getString(R.string.remove)) }
                    }
                }
            }
        }
    }
}


// ---- Level Test ----

@Composable
fun LevelTestScreen(navController: androidx.navigation.NavHostController) {
    val app = NERIVAApp.instance
    val scope = rememberCoroutineScope()
    var question by remember { mutableStateOf<LevelQuestion?>(null) }
    var loading by remember { mutableStateOf(true) }
    var finished by remember { mutableStateOf(false) }
    var resultLevel by remember { mutableStateOf<String?>(null) }
    var resultScore by remember { mutableIntStateOf(0) }
    LaunchedEffect(Unit) { try { question = app.apiClient.levelTestStart().question } catch (_: Exception) {} finally { loading = false } }

    ScreenScaffold(stringResource(R.string.level_test), navController) { padding ->
        Box(Modifier.padding(padding).fillMaxSize().padding(16.dp)) {
            if (loading) CircularProgressIndicator(Modifier.align(Alignment.Center))
            else if (finished) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.align(Alignment.Center)) {
                    Text(stringResource(R.string.done), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                    resultLevel?.let { Text("Your level: $it", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.primary) }
                    if (resultScore > 0) Text("Score: $resultScore", style = MaterialTheme.typography.titleMedium)
                }
            }
            else question?.let { q ->
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Question ${q.index}/${q.total}", style = MaterialTheme.typography.labelLarge)
                    Text(q.question, style = MaterialTheme.typography.titleMedium)
                    q.options.forEach { opt ->
                        Button(
                            onClick = {
                                scope.launch {
                                    loading = true
                                    try {
                                        val resp = app.apiClient.levelTestAnswer(ru.neriva.app.data.api.AnswerRequest(answer = opt))
                                        question = resp.question
                                        resp.level?.let { resultLevel = it }
                                        resp.score?.let { resultScore = it }
                                        if (resp.finished) finished = true
                                    } catch (_: Exception) {} finally { loading = false }
                                }
                            },
                            modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)
                        ) { Text(opt) }
                    }
                }
            }
        }
    }
}

// ---- Progress ----

@Composable
fun ProgressScreen(navController: androidx.navigation.NavHostController) {
    ScreenScaffold(stringResource(R.string.progress), navController) { padding ->
        LearningProgressContent(padding, navController) { p ->
            MetricCard("XP", "${p.xp}")
            MetricCard(stringResource(R.string.level_label), listOfNotNull(p.xpLevel.toString(), p.xpTitle?.takeIf { it.isNotBlank() }).joinToString(" · "))
            MetricCard(ru.neriva.app.NERIVAApp.instance.getString(R.string.lessons_total), "${p.lessonCount}")
            MetricCard(ru.neriva.app.NERIVAApp.instance.getString(R.string.practice), "${p.practiceCount}")
            MetricCard(ru.neriva.app.NERIVAApp.instance.getString(R.string.words_learned), "${p.learnedWords}")
            MetricCard(ru.neriva.app.NERIVAApp.instance.getString(R.string.mistakes), "${p.mistakes}")
            p.streak?.let { MetricCard(ru.neriva.app.NERIVAApp.instance.getString(R.string.habit_calendar), "$it") }
            if (p.premium) MetricCard(ru.neriva.app.NERIVAApp.instance.getString(R.string.status), ru.neriva.app.NERIVAApp.instance.getString(R.string.premium))
        }
    }
}

@Composable
private fun MetricCard(label: String, value: String) {
    Card(Modifier.fillMaxWidth()) {
        Row(Modifier.padding(16.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, style = MaterialTheme.typography.bodyMedium)
            Text(value, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
        }
    }
}

// ---- Awards ----

@Composable
fun AwardsScreen(navController: androidx.navigation.NavHostController) {
    val app = NERIVAApp.instance
    var user by remember { mutableStateOf<UserProfile?>(null) }
    var loading by remember { mutableStateOf(true) }
    LaunchedEffect(Unit) { try { user = app.sessionRepo.getSession().user } catch (_: Exception) {} finally { loading = false } }

    ScreenScaffold(stringResource(R.string.awards), navController) { padding ->
        if (loading) { Box(Modifier.padding(padding).fillMaxSize(), Alignment.Center) { CircularProgressIndicator() } }
        else {
            val currentLevel = (user?.xpLevel ?: 1).coerceIn(1, 20)
            LazyColumn(
                modifier = Modifier.padding(padding).fillMaxSize().padding(16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                // Summary card
                item {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        ru.neriva.app.ui.components.AwardIcon(level = currentLevel, size = 120.dp)
                        Text("Level $currentLevel / 20", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                        Text(user?.xpTitle ?: "", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                        Spacer(Modifier.height(8.dp))
                        Text("${user?.xp ?: 0} XP total", style = MaterialTheme.typography.bodyLarge)
                    }
                }
                // Grid of 20 award tiles
                item {
                    Text(stringResource(R.string.awards), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, modifier = Modifier.fillMaxWidth())
                }
                items((1..20).toList()) { level ->
                    val unlocked = currentLevel >= level
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        ru.neriva.app.ui.components.AwardIcon(
                            level = level,
                            size = 56.dp,
                            grayscale = !unlocked,
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Level $level", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                            Text(
                                if (unlocked) ru.neriva.app.NERIVAApp.instance.getString(R.string.awards_unlocked) else ru.neriva.app.NERIVAApp.instance.getString(R.string.awards_locked),
                                style = MaterialTheme.typography.bodySmall,
                                color = if (unlocked) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
        }
    }
}

// ---- Leaderboard ----

@Composable
fun LeaderboardScreen(navController: androidx.navigation.NavHostController) {
    val app = NERIVAApp.instance
    var entries by remember { mutableStateOf<List<LeaderboardEntry>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    LaunchedEffect(Unit) { try { entries = app.sessionRepo.getLeaderboard().items ?: emptyList() } catch (_: Exception) {} finally { loading = false } }

    ScreenScaffold(stringResource(R.string.leaders), navController) { padding ->
        if (loading) { Box(Modifier.padding(padding).fillMaxSize(), Alignment.Center) { CircularProgressIndicator() } }
        else LazyColumn(Modifier.padding(padding).fillMaxSize().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(vertical = 16.dp)) {
            items(entries) { e ->
                Card(Modifier.fillMaxWidth()) {
                    Row(Modifier.padding(12.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(e.name ?: "—", fontWeight = FontWeight.SemiBold)
                        Text("${e.xp ?: 0} XP", color = MaterialTheme.colorScheme.primary)
                    }
                }
            }
        }
    }
}

// ---- Limits ----

@Composable
fun LimitsScreen(navController: androidx.navigation.NavHostController) {
    val vm: ru.neriva.app.ui.SessionViewModel = androidx.lifecycle.viewmodel.compose.viewModel()
    val state by vm.state.collectAsState()
    val u = state.session?.user

    ScreenScaffold(stringResource(R.string.limits), navController) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            MetricCard(ru.neriva.app.NERIVAApp.instance.getString(R.string.lessons_total), "${u?.lessonsToday ?: 0} / ${u?.lessonLimit ?: 0}")
            MetricCard(ru.neriva.app.NERIVAApp.instance.getString(R.string.practice), "${u?.practiceToday ?: 0} / ${u?.practiceLimit ?: 0}")
            if ((u?.voiceLimit ?: 0) > 0) MetricCard(ru.neriva.app.NERIVAApp.instance.getString(R.string.voices_today), "${u?.voiceToday ?: 0} / ${u?.voiceLimit ?: 0}")
            if (u?.premium != true) {
                Button(onClick = { navController.navigate("premium") }, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.tutor_premium_cta)) }
            }
        }
    }
}

// ---- Mistakes ----

@Composable
fun MistakesScreen(navController: androidx.navigation.NavHostController) {
    val app = NERIVAApp.instance
    val repo = remember { ru.neriva.app.data.repo.MistakesRepository(app.apiClient) }
    val scope = rememberCoroutineScope()
    var mistakes by remember { mutableStateOf<List<MistakeItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var confirmClear by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    suspend fun reload() {
        loading = true
        error = null
        try {
            mistakes = repo.getAll().items ?: emptyList()
        } catch (e: Exception) {
            error = e.message ?: ru.neriva.app.NERIVAApp.instance.getString(R.string.request_failed)
        } finally {
            loading = false
        }
    }
    LaunchedEffect(Unit) { reload() }

    if (confirmClear) {
        AlertDialog(
            onDismissRequest = { confirmClear = false },
            title = { Text(stringResource(R.string.confirm_clear_mistakes)) },
            text = { Text("This will remove all ${mistakes.size} saved mistakes.") },
            confirmButton = {
                Button(
                    onClick = {
                        confirmClear = false
                        scope.launch {
                            busy = true
                            error = null
                            try {
                                repo.clearAll()
                                reload()
                            } catch (e: Exception) {
                                error = e.message ?: ru.neriva.app.NERIVAApp.instance.getString(R.string.request_failed)
                            } finally {
                                busy = false
                            }
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                ) { Text(stringResource(R.string.yes_clear)) }
            },
            dismissButton = { TextButton(onClick = { confirmClear = false }) { Text(stringResource(R.string.cancel)) } },
        )
    }

    ScreenScaffold(stringResource(R.string.mistakes), navController) { padding ->
        if (loading) { Box(Modifier.padding(padding).fillMaxSize(), Alignment.Center) { CircularProgressIndicator() } }
        else LazyColumn(Modifier.padding(padding).fillMaxSize().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(vertical = 16.dp)) {
            error?.let { message ->
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) {
                        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(message, color = MaterialTheme.colorScheme.onErrorContainer, modifier = Modifier.weight(1f))
                            TextButton(onClick = { scope.launch { reload() } }) { Text(stringResource(R.string.retry)) }
                        }
                    }
                }
            }
            item {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (mistakes.isNotEmpty()) {
                        Button(
                            onClick = { navController.navigate("mistake-practice") },
                            modifier = Modifier.weight(1f),
                            enabled = !busy,
                        ) { Text(stringResource(R.string.practice)) }
                        OutlinedButton(
                            onClick = { confirmClear = true },
                            modifier = Modifier.weight(1f),
                            enabled = !busy,
                        ) { Text(stringResource(R.string.clear)) }
                    }
                }
            }
            itemsIndexed(mistakes) { index, m ->
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(m.word ?: "", fontWeight = FontWeight.SemiBold)
                                Text("→ ${m.correction ?: ""}", color = MaterialTheme.colorScheme.error)
                                m.explanation?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                            }
                            IconButton(onClick = {
                                scope.launch {
                                    busy = true
                                    error = null
                                    try {
                                        repo.delete(m.index ?: index)
                                        reload()
                                    } catch (e: Exception) {
                                        error = e.message ?: ru.neriva.app.NERIVAApp.instance.getString(R.string.request_failed)
                                    } finally {
                                        busy = false
                                    }
                                }
                            }, enabled = !busy) {
                                Icon(Icons.Default.Delete, contentDescription = ru.neriva.app.NERIVAApp.instance.getString(R.string.remove), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                }
            }
            if (mistakes.isEmpty()) {
                item { Text(stringResource(R.string.no_mistakes_loaded), color = MaterialTheme.colorScheme.onSurfaceVariant) }
            }
        }
    }
}

// ---- Tools ----

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ToolsScreen(navController: androidx.navigation.NavHostController) {
    val app = NERIVAApp.instance
    val repo = remember { ru.neriva.app.data.repo.ToolsRepository(app.apiClient) }
    val scope = rememberCoroutineScope()
    val context = androidx.compose.ui.platform.LocalContext.current

    var mode by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf("translator") } // translator | voice | image
    var input by remember { mutableStateOf("") }
    var result by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val voice: VoiceToolState = androidx.lifecycle.viewmodel.compose.viewModel()
    val initialProfile by rememberVoiceProfile(mode == "voice")
    val voiceProfile = voice.profile ?: initialProfile
    val microphone = ru.neriva.app.ui.components.rememberMicrophone({ voice.error = it }, voice::replaceClip)
    val recording = microphone.recording

    // Image picker for image-translate mode
    var imageUri by remember { mutableStateOf<android.net.Uri?>(null) }
    val imagePicker = rememberLauncherForActivityResult(
        contract = androidx.activity.result.contract.ActivityResultContracts.GetContent()
    ) { uri: android.net.Uri? -> imageUri = uri }

    val vm: ru.neriva.app.ui.SessionViewModel = androidx.lifecycle.viewmodel.compose.viewModel()
    val state by vm.state.collectAsState()
    val session = state.session
    val langs: List<ru.neriva.app.data.model.LanguageOption> = remember(session) {
        session?.learning_languages?.takeIf { it.isNotEmpty() }
            ?: session?.interface_languages
            ?: emptyList()
    }
    val langCodes: List<String> = remember(langs) {
        langs.map { it.code }.ifEmpty { listOf("en", "ru", "es", "de", "fr") }
    }
    var targetLang by remember { mutableStateOf("ru") }

    fun submit() {
        scope.launch {
            loading = true; error = null
            try {
                when (mode) {
                    "translator" -> {
                        val r = repo.translate(input, sourceLanguage = "auto", targetLanguage = targetLang)
                        result = r.translation ?: r.result ?: r.sourceText
                    }
                    "image" -> {
                        val uri = imageUri ?: throw IllegalStateException(ru.neriva.app.NERIVAApp.instance.getString(R.string.image_message))
                        val tmp = copyUriToTempFile(context, uri, "tool-image")
                        val r = repo.imageTranslate(tmp, targetLang)
                        result = r.translation ?: r.result ?: r.sourceText
                        imageUri = null
                    }
                }
            } catch (e: Exception) {
                error = e.message ?: ru.neriva.app.NERIVAApp.instance.getString(R.string.request_failed)
            } finally { loading = false }
        }
    }

    ScreenScaffold(stringResource(R.string.tools), navController) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().padding(16.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            // Mode tabs (mirrors web tool-switch)
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("translator" to ru.neriva.app.NERIVAApp.instance.getString(R.string.text_translator), "voice" to ru.neriva.app.NERIVAApp.instance.getString(R.string.voice_to_text), "image" to ru.neriva.app.NERIVAApp.instance.getString(R.string.photo_translation)).forEach { (m, label) ->
                    FilterChip(
                        selected = mode == m,
                        enabled = !recording && !loading && !voice.busy,
                        onClick = { mode = m; result = null; error = null },
                        label = { Text(label) },
                        modifier = Modifier.weight(1f),
                    )
                }
            }

            val title = when (mode) {
                "translator" -> ru.neriva.app.NERIVAApp.instance.getString(R.string.quick_translator)
                "voice" -> ru.neriva.app.NERIVAApp.instance.getString(R.string.voice_to_text)
                else -> ru.neriva.app.NERIVAApp.instance.getString(R.string.photo_translation)
            }
            Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)

            when (mode) {
                "translator" -> {
                    OutlinedTextField(
                        value = input, onValueChange = { input = it },
                        label = { Text(stringResource(R.string.paste_text_translate)) },
                        modifier = Modifier.fillMaxWidth(),
                        minLines = 3,
                    )
                }
                "voice" -> {
                    VoiceAllowance(voiceProfile)
                    VoiceRequestControls(voice, microphone, voiceProfile?.canRecord != false) {
                        voice.launchRequest { voice.convert(repo::voiceToTextFile) }
                    }
                }
                "image" -> {
                    imageUri?.let {
                        Text(stringResource(R.string.image_message), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } ?: Text(stringResource(R.string.image_message), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    OutlinedButton(onClick = { imagePicker.launch("image/*") }, modifier = Modifier.fillMaxWidth()) {
                        Icon(androidx.compose.material.icons.Icons.Default.Add, contentDescription = null, modifier = Modifier.size(20.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.attach_screenshot))
                    }
                }
            }

            if (mode != "voice") Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(stringResource(R.string.target_language), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                var langExpanded by remember { mutableStateOf(false) }
                ExposedDropdownMenuBox(expanded = langExpanded, onExpandedChange = { langExpanded = it }) {
                    OutlinedTextField(
                        value = targetLang.uppercase(),
                        onValueChange = {},
                        readOnly = true,
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(langExpanded) },
                        modifier = Modifier.fillMaxWidth().menuAnchor(),
                    )
                    ExposedDropdownMenu(expanded = langExpanded, onDismissRequest = { langExpanded = false }) {
                        langCodes.forEach { code ->
                            DropdownMenuItem(text = { Text(code.uppercase()) }, onClick = { targetLang = code; langExpanded = false })
                        }
                    }
                }
            }

            if (mode != "voice") Button(
                onClick = { submit() },
                enabled = when (mode) {
                    "translator" -> !loading && input.isNotBlank()
                    else -> !loading && imageUri != null
                },
                modifier = Modifier.fillMaxWidth(),
            ) {
                if (loading) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                else Text(stringResource(R.string.send))
            }

            error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            val displayed = if (mode == "voice") voice.output.takeIf { !recording && voice.clip == null } else result
            displayed?.let {
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp)) {
                        Text(stringResource(R.string.result), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Spacer(Modifier.height(4.dp))
                        Text(it, style = MaterialTheme.typography.bodyLarge)
                    }
                }
            }
        }
    }
}

// ---- Settings ----

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(navController: androidx.navigation.NavHostController, onThemeChange: (ru.neriva.app.ThemeManager.ThemeMode) -> Unit = {}, currentThemeMode: ru.neriva.app.ThemeManager.ThemeMode = ru.neriva.app.ThemeManager.ThemeMode.SYSTEM) {
    val app = NERIVAApp.instance
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()
    val vm: ru.neriva.app.ui.SessionViewModel = androidx.lifecycle.viewmodel.compose.viewModel()
    val state by vm.state.collectAsState()
    val user = state.session?.user

    var interfaceLangExpanded by remember { mutableStateOf(false) }
    var learningLangExpanded by remember { mutableStateOf(false) }
    var showDeleteAccount by remember { mutableStateOf(false) }

    LaunchedEffect(state.accountDeleted) {
        if (state.accountDeleted) {
            if (state.accountCleanupFailed) {
                android.widget.Toast.makeText(context, R.string.delete_account_cleanup_failed, android.widget.Toast.LENGTH_LONG).show()
            }
            navController.navigate(ru.neriva.app.ui.nav.Screen.Auth.route) {
                popUpTo(navController.graph.id) { inclusive = true }
                launchSingleTop = true
            }
        }
    }
    if (showDeleteAccount) {
        DeleteAccountDialog(state, onDismiss = { showDeleteAccount = false }, onDelete = vm::deleteAccount)
    }

    val interfaceLang = ru.neriva.app.LanguageManager.getInterfaceLanguage(context)
    val learningLang = ru.neriva.app.LanguageManager.getLearningLanguage(context)
    val interfaceLocales = ru.neriva.app.LanguageManager.getSupportedLocales()
    val learningLocales = ru.neriva.app.LanguageManager.getSupportedLearningLanguages()

    ScreenScaffold(stringResource(R.string.settings), navController) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().padding(16.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Surface(shape = MaterialTheme.shapes.extraLarge, color = MaterialTheme.colorScheme.surface) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(stringResource(R.string.toggle_theme), style = MaterialTheme.typography.headlineSmall)
                    val choices = listOf(
                        Triple(ru.neriva.app.ThemeManager.ThemeMode.LIGHT, R.string.settings_theme_light, Icons.Default.LightMode),
                        Triple(ru.neriva.app.ThemeManager.ThemeMode.DARK, R.string.settings_theme_dark, Icons.Default.DarkMode),
                        Triple(ru.neriva.app.ThemeManager.ThemeMode.SYSTEM, R.string.settings_theme_system, Icons.Default.PhoneAndroid),
                    )
                    choices.forEach { (mode, label, icon) ->
                        val selected = currentThemeMode == mode
                        FilterChip(
                            selected = selected,
                            onClick = { onThemeChange(mode) },
                            label = { Text(stringResource(label)) },
                            leadingIcon = { Icon(icon, null, Modifier.size(20.dp)) },
                            modifier = Modifier.fillMaxWidth(),
                            shape = MaterialTheme.shapes.medium,
                        )
                    }
                }
            }

            HorizontalDivider()

            // Interface language
            Text(stringResource(R.string.interface_language), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            ExposedDropdownMenuBox(expanded = interfaceLangExpanded, onExpandedChange = { interfaceLangExpanded = it }) {
                OutlinedTextField(
                    value = ru.neriva.app.LanguageManager.getLanguageName(interfaceLang),
                    onValueChange = {},
                    readOnly = true,
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(interfaceLangExpanded) },
                    modifier = Modifier.fillMaxWidth().menuAnchor()
                )
                ExposedDropdownMenu(expanded = interfaceLangExpanded, onDismissRequest = { interfaceLangExpanded = false }) {
                    interfaceLocales.forEach { code ->
                        DropdownMenuItem(
                            text = { Text(ru.neriva.app.LanguageManager.getLanguageName(code)) },
                            onClick = {
                                ru.neriva.app.LanguageManager.setInterfaceLanguage(context, code)
                                interfaceLangExpanded = false
                                app.appScope.launch {
                                    try { app.sessionRepo.updateSettings(interfaceLanguage = code) } catch (_: Exception) {}
                                }
                                (context as? Activity)?.let {
                                    ru.neriva.app.LanguageManager.applyLocale(it, code)
                                    it.recreate()
                                }
                            }
                        )
                    }
                }
            }

            // Learning language
            Text(stringResource(R.string.learning_language), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            ExposedDropdownMenuBox(expanded = learningLangExpanded, onExpandedChange = { learningLangExpanded = it }) {
                OutlinedTextField(
                    value = ru.neriva.app.LanguageManager.getLanguageName(learningLang),
                    onValueChange = {},
                    readOnly = true,
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(learningLangExpanded) },
                    modifier = Modifier.fillMaxWidth().menuAnchor()
                )
                ExposedDropdownMenu(expanded = learningLangExpanded, onDismissRequest = { learningLangExpanded = false }) {
                    learningLocales.forEach { code ->
                        DropdownMenuItem(
                            text = { Text(ru.neriva.app.LanguageManager.getLanguageName(code)) },
                            onClick = {
                                ru.neriva.app.LanguageManager.setLearningLanguage(context, code)
                                learningLangExpanded = false
                                scope.launch {
                                    try { app.sessionRepo.updateSettings(learningLanguage = code); vm.refresh() } catch (_: Exception) {}
                                }
                            }
                        )
                    }
                }
            }

            HorizontalDivider()

            // Level selector
            var levelExpanded by remember { mutableStateOf(false) }
            val levels = listOf("A1", "A2", "B1", "B2", "C1", "C2")
            Text(stringResource(R.string.level_label), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            ExposedDropdownMenuBox(expanded = levelExpanded, onExpandedChange = { levelExpanded = it }) {
                OutlinedTextField(
                    value = user?.level ?: "A1",
                    onValueChange = {},
                    readOnly = true,
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(levelExpanded) },
                    modifier = Modifier.fillMaxWidth().menuAnchor()
                )
                ExposedDropdownMenu(expanded = levelExpanded, onDismissRequest = { levelExpanded = false }) {
                    levels.forEach { lv ->
                        DropdownMenuItem(
                            text = { Text(lv) },
                            onClick = {
                                levelExpanded = false
                                scope.launch {
                                    try { app.sessionRepo.updateSettings(level = lv); vm.refresh() } catch (_: Exception) {}
                                }
                            }
                        )
                    }
                }
            }

            user?.let { LearningTopicAction(it.learningFocus.orEmpty(), vm::updateLearningFocus, iconOnly = false) }

            HorizontalDivider()

            // Activation key
            var activationKey by remember { mutableStateOf("") }
            var activationResult by remember { mutableStateOf<String?>(null) }
            Text(stringResource(R.string.activation_key), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            OutlinedTextField(
                value = activationKey, onValueChange = { activationKey = it },
                label = { Text("XXXX-XXXX-XXXX-XXXX") },
                modifier = Modifier.fillMaxWidth()
            )
            Button(onClick = {
                scope.launch {
                    try { app.sessionRepo.activateKey(activationKey); activationResult = ru.neriva.app.NERIVAApp.instance.getString(R.string.ready_title); vm.refresh() }
                    catch (e: Exception) { activationResult = e.message }
                }
            }, enabled = activationKey.isNotBlank(), modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.activate)) }
            activationResult?.let { Text(it, color = MaterialTheme.colorScheme.primary) }

            HorizontalDivider()

            // Change password
            var oldPass by remember { mutableStateOf("") }
            var newPass by remember { mutableStateOf("") }
            var confirmPass by remember { mutableStateOf("") }
            var passResult by remember { mutableStateOf<String?>(null) }
            Text(stringResource(R.string.change_password), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            OutlinedTextField(value = oldPass, onValueChange = { oldPass = it }, label = { Text(stringResource(R.string.current_password)) }, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = newPass, onValueChange = { newPass = it }, label = { Text(stringResource(R.string.new_password)) }, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = confirmPass, onValueChange = { confirmPass = it }, label = { Text(stringResource(R.string.confirm_password)) }, modifier = Modifier.fillMaxWidth())
            Button(onClick = {
                scope.launch {
                    try { app.authRepo.changePassword(oldPass, newPass, confirmPass); passResult = ru.neriva.app.NERIVAApp.instance.getString(R.string.password_changed) }
                    catch (e: Exception) { passResult = e.message }
                }
            }, enabled = oldPass.isNotBlank() && newPass.isNotBlank() && newPass == confirmPass, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.change_password)) }
            passResult?.let { Text(it, color = MaterialTheme.colorScheme.primary) }

            HorizontalDivider()
            if (user?.premium == true) Text("Premium active until: ${user.premiumUntil ?: "-"}")
            Text("Referral code: ${user?.referralCode ?: "-"}")

            HorizontalDivider()

            // Telegram linking
            val telegramAccount = user?.telegramAccount
            val telegramLinked = telegramAccount != null || user?.telegramLinked == true
            val bot = state.session?.telegram_login_bot ?: "NERIVAapp_bot"
            val telegramIntent = remember(bot) {
                android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("https://t.me/$bot"))
            }
            Text(stringResource(R.string.telegram), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            if (telegramLinked) {
                telegramAccount?.name?.let { Text("Linked: $it", style = MaterialTheme.typography.bodyMedium) }
                telegramAccount?.id?.let { Text("Telegram ID: $it", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            } else {
                Text(stringResource(R.string.telegram_link_hint),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                OutlinedButton(
                    onClick = { context.startActivity(telegramIntent) },
                    modifier = Modifier.weight(1f),
                ) {
                    Icon(Icons.Default.Send, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(stringResource(R.string.open_telegram))
                }
                if (!telegramLinked) {
                    Button(
                        onClick = {
                            // Opens the Telegram bot to begin the two-factor linking flow
                            context.startActivity(telegramIntent)
                        },
                        modifier = Modifier.weight(1f),
                    ) { Text(stringResource(R.string.send_code)) }
                }
            }

            HorizontalDivider()

            // Social channels
            Text(stringResource(R.string.social_channels), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            Text(stringResource(R.string.poliglot_social_body), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            SocialLinkButton(ru.neriva.app.NERIVAApp.instance.getString(R.string.telegram), "https://t.me/NERIVAapp_bot", Icons.Default.Send, context)
            SocialLinkButton("YouTube", "https://www.youtube.com/@neriva_app", Icons.Default.PlayCircle, context)
            SocialLinkButton("Instagram", "https://www.instagram.com/neriva.ru", Icons.Default.CameraAlt, context)
            SocialLinkButton("TikTok", "https://tiktok.com/@nerivaru", Icons.Default.MusicNote, context)

            SocialLinkButton(
                stringResource(R.string.auth_privacy_policy),
                "https://neriva.ru/privacy.html?lang=ru",
                Icons.Default.Info,
                context,
            )
            if (user != null) {
                OutlinedButton(
                    onClick = { showDeleteAccount = true },
                    colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
                    modifier = Modifier.fillMaxWidth(),
                ) { Text(stringResource(R.string.delete_account_title)) }
            }

            Spacer(Modifier.weight(1f))
            Button(
                onClick = {
                    scope.launch {
                        if (vm.logout()) {
                            navController.navigate(ru.neriva.app.ui.nav.Screen.Auth.route) { popUpTo(0) }
                        } else {
                            android.widget.Toast.makeText(context, R.string.delete_account_sign_in, android.widget.Toast.LENGTH_SHORT).show()
                            vm.refresh()
                        }
                    }
                },
                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                modifier = Modifier.fillMaxWidth()
            ) { Text(stringResource(R.string.logout)) }
        }
    }
}

@Composable
private fun DeleteAccountDialog(
    state: ru.neriva.app.ui.SessionUiState,
    onDismiss: () -> Unit,
    onDelete: (String) -> Unit,
) {
    var password by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = { if (!state.isDeletingAccount) onDismiss() },
        title = { Text(stringResource(R.string.delete_account_title)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(stringResource(R.string.delete_account_body))
                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = { Text(stringResource(R.string.current_password)) },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    enabled = !state.isDeletingAccount,
                )
                state.deleteAccountError?.let { Text(stringResource(it), color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            TextButton(
                enabled = password.isNotEmpty() && !state.isDeletingAccount,
                colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                onClick = {
                    onDelete(password)
                    password = ""
                },
            ) {
                Text(stringResource(if (state.isDeletingAccount) R.string.delete_account_pending else R.string.delete_account_title))
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !state.isDeletingAccount) { Text(stringResource(R.string.cancel)) }
        },
    )
}

// ---- Referral ----

@Composable
fun ReferralScreen(navController: androidx.navigation.NavHostController) {
    val vm: ru.neriva.app.ui.SessionViewModel = androidx.lifecycle.viewmodel.compose.viewModel()
    val state by vm.state.collectAsState()
    val user = state.session?.user

    ScreenScaffold(stringResource(R.string.referrals), navController) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(stringResource(R.string.referral_code), style = MaterialTheme.typography.labelLarge)
            Text(user?.referralCode ?: "-", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Text("Invited: ${user?.referralCount ?: 0}")
            Text("Balance: ${user?.referralBalance ?: "0"}")
            user?.referralInvitees?.takeIf { it.isNotEmpty() }?.let {
                Text(stringResource(R.string.referral_invitees), style = MaterialTheme.typography.titleMedium)
                it.forEach { inv -> Text("• ${inv.name} — ${inv.xp} XP") }
            }
        }
    }
}

// ---- Bug Report ----

@Composable
fun BugReportScreen(navController: androidx.navigation.NavHostController) {
    val app = NERIVAApp.instance
    val scope = rememberCoroutineScope()
    var desc by remember { mutableStateOf("") }
    var sent by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(false) }

    ScreenScaffold(stringResource(R.string.report_bug), navController) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (sent) {
                Text(stringResource(R.string.bug_report_sent), color = MaterialTheme.colorScheme.secondary, style = MaterialTheme.typography.titleMedium)
            }
            OutlinedTextField(value = desc, onValueChange = { desc = it }, label = { Text(stringResource(R.string.problem_description)) }, modifier = Modifier.fillMaxWidth(), minLines = 4)
            Button(onClick = {
                scope.launch {
                    loading = true
                    try {
                        val body = desc.toRequestBody("text/plain".toMediaType())
                        app.apiClient.bugReport(body, null)
                        sent = true; desc = ""
                    } catch (_: Exception) {} finally { loading = false }
                }
            }, enabled = !loading && desc.isNotBlank(), modifier = Modifier.fillMaxWidth()) {
                if (loading) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Text(stringResource(R.string.send_report))
            }
        }
    }
}

/** Copies a content:// Uri into a temporary file so it can be uploaded as multipart. */
private fun copyUriToTempFile(context: android.content.Context, uri: android.net.Uri, prefix: String): java.io.File {
    val suffix = when (context.contentResolver.getType(uri)) {
        "image/png" -> ".png"
        "image/webp" -> ".webp"
        else -> ".jpg"
    }
    val tmp = java.io.File.createTempFile(prefix, suffix, context.cacheDir)
    context.contentResolver.openInputStream(uri)?.use { input ->
        tmp.outputStream().use { output -> input.copyTo(output) }
    } ?: throw IllegalStateException(ru.neriva.app.NERIVAApp.instance.getString(R.string.request_failed))
    return tmp
}

/** Outlined button that opens an external social link. */
@Composable
private fun SocialLinkButton(
    name: String,
    url: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    context: android.content.Context,
) {
    OutlinedButton(
        onClick = {
            context.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url)))
        },
        modifier = Modifier.fillMaxWidth(),
    ) {
        Icon(icon, contentDescription = name, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text(name)
    }
}
