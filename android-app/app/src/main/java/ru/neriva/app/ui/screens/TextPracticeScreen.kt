package ru.neriva.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavHostController
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import ru.neriva.app.NERIVAApp
import ru.neriva.app.R
import ru.neriva.app.data.repo.PracticeRepository

internal class ReadingViewModel : ViewModel() {
    var state by mutableStateOf(ReadingState())
        private set
    private val repo by lazy { PracticeRepository(NERIVAApp.instance.apiClient) }

    fun source(value: String) { if (!state.busy) state = state.changeSource(value) }
    fun answer(value: String) {
        if (!state.busy) state = state.copy(answer = value, feedback = "", failed = false)
    }
    fun choose(task: String) {
        if (!state.busy && state.task != task) {
            state = state.copy(task = task, answer = "", feedback = "", failed = false)
        }
    }
    fun cards(items: List<ReadingCard>) {
        if (items.size <= 6) state = state.copy(tasks = state.tasks?.copy(cards = items))
    }

    fun prepare(fallback: List<String>) {
        if (!state.canPrepare) return
        val text = state.source
        state = state.copy(busy = true)
        viewModelScope.launch {
            val response = try {
                repo.preparePassage(text)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                null
            }
            state = ReadingState(source = text, tasks = readingTasks(response, fallback))
        }
    }

    fun checkAnswer() {
        if (state.busy || state.task.isBlank() || !validPassage(state.answer)) return
        val prompt = state.prompt()
        state = state.copy(busy = true, feedback = "", failed = false)
        viewModelScope.launch {
            val reply = try {
                repo.send(message = prompt).message
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                null
            }
            state = state.checked(reply)
        }
    }
}

@Composable
internal fun TextPracticeScreen(navController: NavHostController) {
    val vm: ReadingViewModel = viewModel()
    val state = vm.state
    val fallback = listOf(stringResource(R.string.reading_main), stringResource(R.string.reading_detail))
    ScreenScaffold(stringResource(R.string.reading_title), navController) { padding ->
        Column(
            Modifier.fillMaxSize().padding(padding).imePadding()
                .verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            ReadingInput(state.source, R.string.reading_source, !state.busy, vm::source)
            if (state.tasks == null || state.canPrepare) {
                Button(onClick = { vm.prepare(fallback) }, enabled = state.canPrepare,
                    modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.reading_prepare))
                }
            }
            if (state.busy && state.tasks == null) LinearProgressIndicator(Modifier.fillMaxWidth())
            state.tasks?.let { tasks ->
                if (tasks.fallback) Text(stringResource(R.string.reading_fallback))
                Text(stringResource(R.string.reading_choose), style = MaterialTheme.typography.titleMedium)
                tasks.options.forEach { task ->
                    OutlinedButton(
                        onClick = { vm.choose(task) }, enabled = !state.busy,
                        modifier = Modifier.fillMaxWidth().semantics { selected = state.task == task },
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = if (state.task == task) MaterialTheme.colorScheme.secondaryContainer
                                else MaterialTheme.colorScheme.surface,
                        ),
                    ) { Text(task) }
                }
                if (state.task.isNotEmpty()) {
                    ReadingInput(state.answer, R.string.reading_answer, !state.busy, vm::answer)
                    Button(onClick = vm::checkAnswer, enabled = validPassage(state.answer) && !state.busy,
                        modifier = Modifier.fillMaxWidth()) {
                        Text(stringResource(R.string.reading_check))
                    }
                }
                if (state.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (state.failed) Text(stringResource(R.string.reading_error), color = MaterialTheme.colorScheme.error)
                if (state.feedback.isNotEmpty()) Text(state.feedback)
                HorizontalDivider()
                if (!state.busy || state.task.isNotBlank()) ReadingCards(tasks.cards, vm::cards)
            }
        }
    }
}

@Composable
private fun ReadingInput(text: String, label: Int, enabled: Boolean, onValue: (String) -> Unit) {
    val count = text.characterCount()
    OutlinedTextField(
        value = text, onValueChange = onValue, enabled = enabled, modifier = Modifier.fillMaxWidth(),
        label = { Text(stringResource(label)) }, minLines = 3, maxLines = 7,
        isError = count > PassageLimit, supportingText = { Text("$count / $PassageLimit") },
    )
}

@Composable
private fun ReadingCards(cards: List<ReadingCard>, update: (List<ReadingCard>) -> Unit) {
    val selected = printableReadingCards(cards)
    Text(stringResource(R.string.reading_words), style = MaterialTheme.typography.titleMedium)
    cards.forEachIndexed { index, card ->
        fun replace(value: ReadingCard) = update(cards.toMutableList().apply { this[index] = value })
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(
                        value = card.included, role = Role.Checkbox,
                        onValueChange = { replace(card.copy(included = it)) },
                    ),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = card.included, onCheckedChange = null)
                    Spacer(Modifier.width(12.dp))
                    Text(stringResource(R.string.reading_include, index + 1))
                }
                OutlinedTextField(value = card.word, onValueChange = { replace(card.copy(word = it)) },
                    label = { Text(stringResource(R.string.reading_word)) }, modifier = Modifier.fillMaxWidth(),
                    isError = card.included && card.word.characterCount() > 80)
                OutlinedTextField(value = card.translation, onValueChange = { replace(card.copy(translation = it)) },
                    label = { Text(stringResource(R.string.translation)) }, modifier = Modifier.fillMaxWidth(),
                    isError = card.included && card.translation.characterCount() > 180)
            }
        }
    }
    if (cards.size < 6) {
        OutlinedButton(onClick = { update(cards + ReadingCard("", "")) }) {
            Text(stringResource(R.string.reading_add))
        }
    }
    if (selected.isNotEmpty()) {
        key(selected) { WordCardExport { selected } }
    } else if (cards.any { it.included }) {
        Text(stringResource(R.string.reading_invalid), color = MaterialTheme.colorScheme.error)
    }
}
