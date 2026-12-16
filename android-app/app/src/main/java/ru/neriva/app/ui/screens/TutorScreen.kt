package ru.neriva.app.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.Bookmark
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.draw.clip
import androidx.compose.material.icons.outlined.EmojiEvents
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import ru.neriva.app.LanguageManager
import ru.neriva.app.NERIVAApp
import ru.neriva.app.R
import ru.neriva.app.data.model.AiTutorResponse
import ru.neriva.app.data.model.LessonData
import ru.neriva.app.data.model.WordData
import ru.neriva.app.data.repo.TutorRepository
import ru.neriva.app.ui.components.NerivaAction
import ru.neriva.app.ui.components.nerivaWingCover

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TutorScreen(navController: NavHostController, learningFocus: String = "", reviewLessonId: String? = null) {
    val app = NERIVAApp.instance
    val repo = remember { TutorRepository(app.apiClient) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val snackbar = remember { SnackbarHostState() }
    val actor by app.phrasebookAccounts.active.collectAsState()
    val savedPhrases by key(actor) {
        remember(app, actor) { app.phrasebookRepo.observeAll(actor) }.collectAsState(initial = emptyList())
    }
    LaunchedEffect(actor) {
        val active = actor
        if (active != null) {
            try {
                app.phrasebookRepo.refreshIfEmpty(active)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // A missing bookmark list must not interrupt the lesson.
            }
        }
    }
    val saved = remember(savedPhrases) { savedPhrases.map { it.phrase.lowercase() }.toSet() }
    var savingPhrase by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(true) }
    var response by remember { mutableStateOf<AiTutorResponse?>(null) }
    var sessionId by rememberSaveable { mutableStateOf<String?>(null) }
    var lesson by remember { mutableStateOf<LessonData?>(null) }
    var failed by remember { mutableStateOf(false) }
    var answer by rememberSaveable { mutableStateOf("") }

    suspend fun request(input: String? = null, restart: Boolean = false, isChoice: Boolean = false) {
        loading = true
        failed = false
        try {
            val result = when {
                restart -> repo.restart(requireNotNull(response?.session?.lessonId ?: reviewLessonId))
                input != null -> repo.answer(input, sessionId, response?.nextStep?.stage?.ifBlank { null } ?: response?.currentStage.orEmpty(), isChoice)
                else -> repo.openLesson(sessionId, reviewLessonId)
            }
            if (restart) {
                sessionId = null
                lesson = null
            }
            sessionId = result.session?.id ?: sessionId
            response = result
            lesson = result.lesson ?: result.nextStep?.lesson ?: lesson
            if (input != null) answer = tutorDraftAfterCheck(answer, result.feedback?.ok)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            failed = true
        } finally {
            loading = false
        }
    }

    LaunchedEffect(Unit) { request() }

    fun submit(input: String, isChoice: Boolean) {
        if (loading || input.isBlank()) return
        scope.launch { request(input.trim(), isChoice = isChoice) }
    }

    fun saveWord(word: WordData) {
        val active = actor ?: return
        if (savingPhrase) return
        savingPhrase = true
        scope.launch {
            val target = word.target?.trim().orEmpty()
            val translation = word.interfaceTranslation?.trim().orEmpty()
            val example = word.exampleSentenceTarget?.trim().orEmpty()
            val message = try {
                app.phrasebookRepo.save(
                    phrase = example.ifEmpty { target },
                    translation = if (example.isEmpty()) translation else word.exampleTranslationInterface,
                    note = when {
                        example.isEmpty() -> null
                        translation.isEmpty() -> target
                        else -> context.getString(R.string.tutor_note_word_translation, target, translation)
                    },
                    source = "lesson",
                    actor = active,
                    language = LanguageManager.getLearningLanguage(context),
                )
                R.string.tutor_note_saved
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                R.string.tutor_note_save_failed
            } finally {
                savingPhrase = false
            }
            snackbar.showSnackbar(context.getString(message))
        }
    }

    val scroll = rememberScrollState()
    val complete = response?.let {
        it.session?.status == "complete" || it.currentStage == "complete" ||
            it.nextStep?.stage == "complete" || it.nextStep?.kind == "complete"
    } == true
    LaunchedEffect(complete) { if (complete) scroll.scrollTo(0) }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.ai_tutor), style = MaterialTheme.typography.titleLarge) },
                navigationIcon = {
                    IconButton(onClick = { navController.popBackStack() }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.back))
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
            )
        },
    ) { padding ->
        Box(
            Modifier.fillMaxSize().padding(padding).verticalScroll(scroll),
            contentAlignment = Alignment.TopCenter,
        ) {
            Column(
                Modifier.widthIn(max = 1080.dp).fillMaxWidth().padding(start = 18.dp, end = 18.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                val current = response
                if (current == null) {
                    TutorPanel {
                        if (loading) {
                            CircularProgressIndicator(Modifier.size(28.dp), strokeWidth = 3.dp)
                            Text(stringResource(R.string.tutor_loading), style = MaterialTheme.typography.titleMedium)
                        } else if (failed) {
                            Text(stringResource(R.string.tutor_start_failed), color = MaterialTheme.colorScheme.error)
                            NerivaAction(stringResource(R.string.retry), onClick = { scope.launch { request() } })
                        }
                    }
                } else if (complete) {
                    TutorCompletion(current, lesson, loading, failed) { scope.launch { request(restart = true) } }
                } else {
                    val stage = current.nextStep?.stage?.takeIf { it.isNotBlank() } ?: current.currentStage
                    tutorPhase(stage)?.let { TutorPhaseMeter(it) }
                    val material = lesson
                    material?.let { TutorLessonCover(it) }
                    BoxWithConstraints(Modifier.fillMaxWidth()) {
                        val wide = maxWidth >= 680.dp && material != null
                        val reading: @Composable () -> Unit = {
                            if (material != null) TutorReading(material, tutorArtwork(learningFocus), saved, savingPhrase, ::saveWord)
                        }
                        val exercise: @Composable () -> Unit = {
                            TutorExercise(current, answer, { answer = it }, loading, failed, ::submit)
                        }
                        if (wide) {
                            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                                Column(Modifier.weight(1.15f), verticalArrangement = Arrangement.spacedBy(12.dp)) { reading() }
                                Column(Modifier.weight(1f)) { exercise() }
                            }
                        } else {
                            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                reading()
                                exercise()
                            }
                        }
                    }
                }
            }
        }
    }
}

internal fun tutorPhase(stage: String?): Int? = when {
    stage == "story_intro" -> 0
    stage == "retell" || stage?.startsWith("question_") == true -> 1
    stage?.startsWith("word_learn_") == true -> 2
    stage?.startsWith("word_recall_") == true -> 3
    stage in listOf("production", "lesson_feedback", "review_schedule") -> 4
    else -> null
}

@Composable
private fun TutorPhaseMeter(phase: Int) {
    val labels = listOf(R.string.tutor_step_story, R.string.tutor_step_retell, R.string.tutor_step_words,
        R.string.tutor_step_final_check, R.string.tutor_step_writing)
    val colors = MaterialTheme.colorScheme
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("${phase + 1} / ${labels.size}  ·  ${stringResource(labels[phase])}", style = MaterialTheme.typography.titleMedium)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            labels.indices.forEach { index ->
                Surface(modifier = Modifier.weight(1f).height(6.dp), shape = MaterialTheme.shapes.small,
                    color = if (index <= phase) colors.primary else colors.surfaceVariant) {}
            }
        }
    }
}

@Composable
private fun TutorLessonCover(lesson: LessonData) {
    Surface(shape = MaterialTheme.shapes.extraLarge) {
        Column(
            Modifier.fillMaxWidth()
                .nerivaWingCover()
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Image(painterResource(R.drawable.neriva_brand_symbol), null, Modifier.width(37.dp))
                val metadata = listOfNotNull(lesson.theme, lesson.level?.takeUnless { lesson.theme?.contains(it, ignoreCase = true) == true })
                    .filter { it.isNotBlank() }.joinToString(" · ")
                if (metadata.isNotBlank()) Text(metadata, color = Color(0xFFE8EBFF), style = MaterialTheme.typography.labelLarge)
            }
            Text(
                lesson.title?.takeIf { it.isNotBlank() } ?: stringResource(R.string.ai_tutor),
                modifier = Modifier.semantics { heading() },
                color = Color.White,
                style = MaterialTheme.typography.displaySmall,
            )
            lesson.lessonGoal?.takeIf { it.isNotBlank() }?.let {
                Text(it, color = Color(0xFFE8EBFF), style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

@Composable
private fun TutorReading(lesson: LessonData, artwork: Int, saved: Set<String>, saving: Boolean, onSave: (WordData) -> Unit) {
    val colors = MaterialTheme.colorScheme
    lesson.story?.textTarget?.takeIf { it.isNotBlank() }?.let { story ->
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Image(
                painterResource(artwork), contentDescription = null,
                modifier = Modifier.fillMaxWidth().heightIn(max = 214.dp).aspectRatio(1.9f)
                    .clip(MaterialTheme.shapes.large),
                contentScale = ContentScale.Crop,
            )
            TutorPanel {
                TutorHeading(stringResource(R.string.tutor_step_story))
                Text(story, style = MaterialTheme.typography.bodyLarge)
            }
        }
    }
    if (lesson.words.any { !it.target.isNullOrBlank() }) {
        TutorPanel {
            TutorHeading(stringResource(R.string.tutor_words))
            lesson.words.forEach { word ->
                val target = word.target?.trim().orEmpty()
                if (target.isEmpty()) return@forEach
                val example = word.exampleSentenceTarget?.trim().orEmpty()
                val translation = word.interfaceTranslation?.trim().orEmpty()
                val isSaved = example.ifEmpty { target }.lowercase() in saved
                Surface(
                    onClick = { onSave(word) },
                    enabled = !saving && !isSaved,
                    shape = MaterialTheme.shapes.medium,
                    color = colors.surfaceVariant,
                ) {
                    Row(
                        Modifier.fillMaxWidth().padding(12.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(target, style = MaterialTheme.typography.titleMedium)
                            if (translation.isNotEmpty()) Text(translation, style = MaterialTheme.typography.bodyMedium)
                            if (example.isNotEmpty()) Text(example, style = MaterialTheme.typography.bodySmall, color = colors.onSurfaceVariant)
                        }
                        Icon(
                            if (isSaved) Icons.Outlined.Check else Icons.Outlined.Bookmark,
                            stringResource(if (isSaved) R.string.tutor_note_saved else R.string.save_to_phrasebook),
                            tint = colors.primary,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun TutorExercise(
    response: AiTutorResponse,
    answer: String,
    onAnswerChange: (String) -> Unit,
    loading: Boolean,
    failed: Boolean,
    onSubmit: (String, Boolean) -> Unit,
) {
    val step = response.nextStep
    val colors = MaterialTheme.colorScheme
    TutorPanel {
        TutorHeading(step?.title?.takeIf { it.isNotBlank() } ?: stringResource(R.string.tutor_user_turn))
        AnimatedContent(
            targetState = response.feedback,
            transitionSpec = { fadeIn() togetherWith fadeOut() },
            label = "tutorFeedback",
        ) { feedback ->
            if (feedback != null && (feedback.ok != null || !feedback.message.isNullOrBlank())) {
                val positive = feedback.ok == true
                Surface(
                    modifier = Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
                    shape = MaterialTheme.shapes.medium,
                    color = if (positive) colors.primaryContainer else if (feedback.ok == false) colors.errorContainer else colors.surfaceVariant,
                    contentColor = if (positive) colors.onPrimaryContainer else if (feedback.ok == false) colors.onErrorContainer else colors.onSurfaceVariant,
                ) {
                    Row(Modifier.padding(14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Icon(if (positive) Icons.Outlined.Check else Icons.Outlined.Refresh, null)
                        Text(
                            feedback.message?.takeIf { it.isNotBlank() }
                                ?: stringResource(if (positive) R.string.correct else R.string.tutor_feedback_wrong),
                        )
                    }
                }
            }
        }
        AnimatedContent(step, transitionSpec = { fadeIn() togetherWith fadeOut() }, label = "tutorPrompt") { current ->
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                val question = current?.question?.questionTarget
                current?.instruction?.takeIf { it.isNotBlank() && it != question }?.let { Text(it, color = colors.onSurfaceVariant) }
                question?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.headlineSmall) }
            }
        }
        step?.options.orEmpty().filter { !it.text.isNullOrBlank() }.forEachIndexed { index, option ->
            val value = option.text.orEmpty()
            NerivaAction(
                label = value,
                onClick = { onSubmit(option.id?.takeIf { it.isNotBlank() } ?: value, true) },
                enabled = !loading,
                modifier = Modifier.fillMaxWidth(),
                optionNumber = index + 1,
            )
        }
        if (step?.kind in setOf("story", "word_learn")) {
            NerivaAction(stringResource(R.string.tutor_continue), { onSubmit("continue", true) }, enabled = !loading, modifier = Modifier.fillMaxWidth())
        } else if (step?.options.orEmpty().none { !it.text.isNullOrBlank() }) {
            OutlinedTextField(
                value = answer,
                onValueChange = onAnswerChange,
                label = { Text(stringResource(R.string.lesson_answer)) },
                modifier = Modifier.fillMaxWidth(),
                enabled = !loading,
                maxLines = 5,
            )
            NerivaAction(
                label = stringResource(R.string.send),
                onClick = { onSubmit(answer, false) },
                enabled = !loading && answer.isNotBlank(),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        AnimatedVisibility(loading) { LinearProgressIndicator(Modifier.fillMaxWidth()) }
        if (failed) {
            Text(stringResource(R.string.tutor_send_again), color = colors.error, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
        }
    }
}

@Composable
private fun tutorArtwork(focus: String): Int {
    val topic = focus.trim()
    return when {
        topic.isEmpty() -> R.drawable.tutor_art_mixed
        topic.equals(stringResource(R.string.roleplay_scenario_restaurant), true) -> R.drawable.tutor_art_restaurant
        topic.equals(stringResource(R.string.roleplay_scenario_work), true) -> R.drawable.tutor_art_work
        topic.equals(stringResource(R.string.roleplay_scenario_travel), true) -> R.drawable.tutor_art_travel
        topic.equals(stringResource(R.string.roleplay_scenario_exam), true) -> R.drawable.tutor_art_exam
        else -> R.drawable.tutor_art_custom
    }
}

@Composable
private fun TutorCompletion(
    response: AiTutorResponse,
    lesson: LessonData?,
    loading: Boolean,
    failed: Boolean,
    onRestart: () -> Unit,
) {
    TutorPanel {
        Icon(Icons.Outlined.EmojiEvents, null, Modifier.size(42.dp), tint = MaterialTheme.colorScheme.primary)
        TutorHeading(stringResource(R.string.tutor_lesson_complete))
        lesson?.title?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.titleLarge) }
        response.feedback?.message?.takeIf { it.isNotBlank() }?.let { Text(it) }
        (response.rewardXp ?: response.xp)?.takeIf { it > 0 }?.let {
            Text("+$it XP", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.primary)
        }
        NerivaAction(stringResource(R.string.tutor_restart), onRestart, enabled = !loading)
        AnimatedVisibility(loading) { LinearProgressIndicator(Modifier.fillMaxWidth()) }
        if (failed) Text(stringResource(R.string.try_again), color = MaterialTheme.colorScheme.error)
    }
}

@Composable
private fun TutorPanel(content: @Composable ColumnScope.() -> Unit) {
    Surface(Modifier.fillMaxWidth(), shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.surface) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp), content = content)
    }
}

@Composable
private fun TutorHeading(label: String) {
    Text(label, Modifier.semantics { heading() }, style = MaterialTheme.typography.headlineSmall)
}

internal fun tutorDraftAfterCheck(draft: String, accepted: Boolean?) =
    if (accepted == true) "" else draft
