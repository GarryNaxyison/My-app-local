package ru.neriva.app.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import ru.neriva.app.R
import ru.neriva.app.NERIVAApp
import ru.neriva.app.data.repo.PhrasebookActor
import ru.neriva.app.data.repo.VocabularyRepository
import ru.neriva.app.data.model.VocabularyItem
import ru.neriva.app.data.writeWordCards

@Composable
internal fun WordCardExport(repo: VocabularyRepository) {
    WordCardExport {
        val first = repo.getList(0)
        val items = first.items.orEmpty().toMutableList()
        for (page in 1 until (first.totalPages ?: 1)) {
            items += repo.getList(page).items.orEmpty()
        }
        items
    }
}

internal data class PendingCardExport(val actor: PhrasebookActor, val items: List<VocabularyItem>, val fold: Boolean)

internal class WordCardExportState : ViewModel() {
    // Kept in memory across rotation while the Android document chooser is open.
    // Never write a private card snapshot or credential into saved instance state.
    var pending by mutableStateOf<PendingCardExport?>(null)
}

@Composable
internal fun WordCardExport(loadItems: suspend () -> List<VocabularyItem>) {
    val app = NERIVAApp.instance
    val actor by app.phrasebookAccounts.active.collectAsState()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var choosing by remember { mutableStateOf(false) }
    var working by remember { mutableStateOf(false) }
    var failure by remember(actor) { mutableStateOf(false) }
    var saved by remember(actor) { mutableStateOf(false) }
    var omitted by remember(actor) { mutableStateOf(emptyList<String>()) }
    val instanceKey = rememberSaveable { java.util.UUID.randomUUID().toString() }
    val exportState: WordCardExportState = viewModel(key = "word-card-$instanceKey")

    fun isCurrent(captured: PhrasebookActor): Boolean =
        captured === app.phrasebookAccounts.active.value && captured.cookie == app.phrasebookCookie()
    LaunchedEffect(actor) {
        if (exportState.pending?.actor !== actor) exportState.pending = null
        choosing = false
    }
    val exporter = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/pdf")) { uri ->
        val export = exportState.pending
        exportState.pending = null
        if (uri != null && export != null && isCurrent(export.actor)) {
            working = true
            scope.launch {
                try {
                    val result = withContext(Dispatchers.IO) {
                        writeWordCards(context, uri, export.items, export.fold) { isCurrent(export.actor) }
                    }
                    if (isCurrent(export.actor)) {
                        omitted = result.omitted
                        saved = result.written
                    }
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Exception) {
                    if (isCurrent(export.actor)) failure = true
                } finally {
                    working = false
                }
            }
        }
    }
    fun prepare(fold: Boolean) {
        val captured = actor ?: return
        if (!isCurrent(captured) || working || exportState.pending != null) return
        choosing = false
        working = true
        scope.launch {
            try {
                val items = loadItems().filter { it.word.isNotBlank() }.toList()
                if (!isCurrent(captured)) return@launch
                require(items.isNotEmpty())
                exportState.pending = PendingCardExport(captured, items, fold)
                exporter.launch(context.getString(if (fold) R.string.word_cards_fold_filename else R.string.word_cards_cut_filename))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                exportState.pending = null
                if (isCurrent(captured)) failure = true
            } finally {
                working = false
            }
        }
    }
    OutlinedButton(onClick = { choosing = true; saved = false; failure = false; omitted = emptyList() },
        enabled = !working && exportState.pending == null && actor != null) {
        Text(stringResource(R.string.word_cards_export))
    }
    if (working) LinearProgressIndicator()
    if (saved) Text(stringResource(R.string.word_cards_saved))
    if (omitted.isNotEmpty()) {
        Text(stringResource(R.string.word_cards_omitted, omitted.size, omitted.first().take(60)),
            color = MaterialTheme.colorScheme.error)
    }
    if (failure) Text(stringResource(R.string.word_cards_failed), color = MaterialTheme.colorScheme.error)
    if (choosing) {
        AlertDialog(
            onDismissRequest = { choosing = false },
            title = { Text(stringResource(R.string.word_cards_export)) },
            text = { Text(stringResource(R.string.word_cards_layout)) },
            confirmButton = {
                TextButton(onClick = { prepare(true) }) { Text(stringResource(R.string.word_cards_fold)) }
            },
            dismissButton = {
                TextButton(onClick = { prepare(false) }) { Text(stringResource(R.string.word_cards_cut)) }
            },
        )
    }
}
