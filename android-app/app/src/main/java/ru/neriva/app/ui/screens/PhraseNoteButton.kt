package ru.neriva.app.ui.screens

import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import ru.neriva.app.NERIVAApp
import ru.neriva.app.R
import ru.neriva.app.data.repo.PhrasebookActor

internal fun noteSuggestions(vararg phrases: String?): List<String> =
    phrases.mapNotNull { it?.trim()?.takeIf { text -> text.isNotEmpty() && text.codePointCount(0, text.length) <= 500 } }
        .distinctBy { it.lowercase() }

@Composable
internal fun PhraseNoteButton(phrases: List<String>, source: String, enabled: Boolean = true) {
    if (phrases.isEmpty()) return
    val actor by NERIVAApp.instance.phrasebookAccounts.active.collectAsState()
    val active = actor ?: return
    key(active) { PhraseNoteDialog(phrases, source, enabled, active) }
}

@Composable
private fun PhraseNoteDialog(phrases: List<String>, source: String, enabled: Boolean, actor: PhrasebookActor) {
    var open by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<Int?>(null) }
    val scope = rememberCoroutineScope()
    val app = NERIVAApp.instance
    TextButton(enabled = enabled, onClick = { open = true; failure = null }) {
        Text(stringResource(R.string.save_to_phrasebook))
    }
    if (!open) return
    AlertDialog(
        onDismissRequest = { if (!saving) open = false },
        title = { Text(stringResource(R.string.save_to_phrasebook)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(stringResource(R.string.note_choose_phrase))
                if (saving) LinearProgressIndicator(Modifier.fillMaxWidth())
                failure?.let { Text(stringResource(it), color = MaterialTheme.colorScheme.error) }
                phrases.forEach { phrase ->
                    OutlinedButton(
                        enabled = !saving,
                        modifier = Modifier.fillMaxWidth(),
                        onClick = {
                            if (saving) return@OutlinedButton
                            saving = true
                            failure = null
                            scope.launch {
                                try {
                                    app.phrasebookRepo.saveSuggestion(phrase, source, actor)
                                    open = false
                                    Toast.makeText(app, R.string.tutor_note_saved, Toast.LENGTH_SHORT).show()
                                } catch (cancelled: CancellationException) {
                                    throw cancelled
                                } catch (e: Exception) {
                                    failure = if ((e as? retrofit2.HttpException)?.code() == 409)
                                        R.string.note_full else R.string.tutor_note_save_failed
                                } finally {
                                    saving = false
                                }
                            }
                        },
                    ) { Text(phrase) }
                }
            }
        },
        confirmButton = {
            TextButton(enabled = !saving, onClick = { open = false }) { Text(stringResource(R.string.cancel)) }
        },
    )
}
