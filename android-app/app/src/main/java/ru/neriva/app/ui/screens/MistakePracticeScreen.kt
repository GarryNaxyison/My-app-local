package ru.neriva.app.ui.screens

import ru.neriva.app.R

import androidx.compose.ui.res.stringResource

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import ru.neriva.app.NERIVAApp
import ru.neriva.app.data.repo.MistakesRepository
import ru.neriva.app.data.repo.WeeklyExample

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MistakePracticeScreen(navController: androidx.navigation.NavHostController, reviewId: String? = null) {
    val app = NERIVAApp.instance
    val repo = remember { MistakesRepository(app.apiClient) }
    val scope = rememberCoroutineScope()
    var word by remember { mutableStateOf<String?>(null) }
    var correction by remember { mutableStateOf<String?>(null) }
    var context by remember { mutableStateOf<String?>(null) }
    var answer by remember { mutableStateOf("") }
    var result by remember { mutableStateOf<String?>(null) }
    var done by rememberSaveable { mutableStateOf(false) }
    var loading by remember { mutableStateOf(!done) }
    var xp by rememberSaveable { mutableIntStateOf(0) }
    var selectedId by rememberSaveable { mutableStateOf(reviewId) }
    var exampleScope by rememberSaveable { mutableStateOf<String?>(null) }
    var transfer by rememberSaveable { mutableStateOf<TransferTask?>(null) }

    var failed by remember { mutableStateOf(false) }
    var attempt by remember { mutableIntStateOf(0) }
    LaunchedEffect(attempt) {
        if (done) return@LaunchedEffect
        failed = false
        loading = true
        try {
            val r = repo.startPractice(selectedId)
            if (r.empty) { done = true } else {
                word = requireNotNull(r.mistake?.word)
                selectedId = selectedId ?: r.mistake.reviewId?.takeIf { it.isNotBlank() }
                context = r.mistake.explanation
            }
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (_: Exception) { failed = true } finally { loading = false }
    }

    Scaffold(topBar = {
        TopAppBar(
            title = { Text(stringResource(R.string.mistake_repair_plan)) },
            navigationIcon = { IconButton(onClick = { navController.popBackStack() }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, ru.neriva.app.NERIVAApp.instance.getString(R.string.back)) } }
        )
    }) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (loading) { Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator() }; return@Column }
            if (failed) {
                Text(stringResource(R.string.today_check_failed), color = MaterialTheme.colorScheme.error)
                if (word == null) {
                    OutlinedButton(onClick = { attempt++ }) { Text(stringResource(R.string.retry)) }
                    return@Column
                }
            }
            if (done) {
                Text(stringResource(R.string.done), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                if (xp > 0) Text("+$xp XP", color = MaterialTheme.colorScheme.primary)
                val task = transfer
                val id = selectedId
                if (task != null && id != null) {
                    TransferExercise(task, id, repo, exampleScope) { navController.popBackStack() }
                } else {
                    TextButton(onClick = { navController.popBackStack() }) { Text(stringResource(R.string.transfer_back)) }
                }
                return@Column
            }
            word?.let {
                Text(stringResource(R.string.mistake_original), style = MaterialTheme.typography.labelLarge)
                Text(it, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            }
            correction?.let {
                    Text(stringResource(R.string.correct), style = MaterialTheme.typography.labelLarge)
                Text(it, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
            }
            context?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            result?.let { Text(it, color = MaterialTheme.colorScheme.secondary) }
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = answer, onValueChange = { answer = it },
                label = { Text(stringResource(R.string.type_answer)) },
                modifier = Modifier.fillMaxWidth()
            )
            Button(
                onClick = {
                    scope.launch {
                        loading = true
                        failed = false
                        try {
                            val r = repo.answerPractice(answer.trim(), selectedId)
                            if (r.correct || r.empty) {
                                xp = r.xp ?: 0
                                transfer = r.transferTask()
                                exampleScope = WeeklyExample.scopeFor(r.user?.accountCode, r.user?.language)
                                selectedId = r.mistake?.reviewId ?: selectedId
                                done = true
                            } else {
                                correction = r.mistake?.correction
                                result = r.message ?: app.getString(R.string.retry)
                            }
                        } catch (e: kotlinx.coroutines.CancellationException) {
                            throw e
                        } catch (_: Exception) { failed = true } finally { loading = false }
                    }
                },
                enabled = !loading && answer.isNotBlank() && !done,
                modifier = Modifier.fillMaxWidth()
            ) { Text(stringResource(R.string.send)) }
        }
    }
}

@Composable
private fun TransferExercise(task: TransferTask, id: String, repo: MistakesRepository, exampleScope: String?, close: () -> Unit) {
    var input by rememberSaveable { mutableStateOf("") }
    var tried by rememberSaveable { mutableStateOf(false) }
    var showHint by rememberSaveable { mutableStateOf(false) }
    var showExample by rememberSaveable { mutableStateOf(false) }
    var solved by rememberSaveable { mutableStateOf(false) }
    var recent by rememberSaveable { mutableStateOf<Int?>(null) }
    var retry by remember { mutableIntStateOf(0) }
    var saveFailed by remember { mutableStateOf(false) }

    LaunchedEffect(id, solved, retry) {
        if (!solved || recent != null) return@LaunchedEffect
        saveFailed = false
        try {
            recent = repo.finishTransfer(id).recent
            runCatching { WeeklyExample.save(NERIVAApp.instance.encryptedPrefs, exampleScope, input) }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            saveFailed = true
        }
    }

    HorizontalDivider()
    Text(stringResource(R.string.transfer_title), style = MaterialTheme.typography.titleLarge)
    Text(stringResource(task.prompt))
    if (solved) {
        Text(input.trim(), style = MaterialTheme.typography.titleMedium)
        Text(stringResource(R.string.transfer_success), color = MaterialTheme.colorScheme.primary)
        when {
            saveFailed -> {
                Text(stringResource(R.string.transfer_error), color = MaterialTheme.colorScheme.error)
                OutlinedButton(onClick = { retry++ }) { Text(stringResource(R.string.retry)) }
            }
            recent != null -> Text(stringResource(R.string.transfer_recent, requireNotNull(recent)))
            else -> LinearProgressIndicator(Modifier.fillMaxWidth())
        }
    } else {
        OutlinedTextField(
            value = input,
            onValueChange = { input = it; tried = false },
            label = { Text(stringResource(R.string.type_answer)) },
            modifier = Modifier.fillMaxWidth(),
            isError = tried,
        )
        if (tried) Text(stringResource(R.string.transfer_mismatch))
        Button(onClick = {
            solved = task.accepts(input)
            tried = !solved
        }, enabled = input.isNotBlank(), modifier = Modifier.fillMaxWidth()) {
            Text(stringResource(R.string.check))
        }
        if (showHint || tried) Text(stringResource(task.hint))
        else TextButton(onClick = { showHint = true }) { Text(stringResource(R.string.transfer_hint)) }
        if (showExample) Text(task.example, style = MaterialTheme.typography.titleMedium)
        else TextButton(onClick = { showExample = true }) { Text(stringResource(R.string.transfer_example)) }
    }
    TextButton(onClick = close) { Text(stringResource(if (solved) R.string.transfer_back else R.string.skip)) }
}
