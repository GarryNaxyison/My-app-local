package ru.neriva.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import kotlinx.coroutines.CancellationException
import ru.neriva.app.NERIVAApp
import ru.neriva.app.R
import ru.neriva.app.data.repo.*
import ru.neriva.app.data.model.VocabularyItem
import ru.neriva.app.ui.nav.Screen

@Composable
private fun StudyPage(
    nav: NavHostController, title: Int,
    content: @Composable ColumnScope.(String, StudyState, ((StudyState) -> StudyState) -> Boolean) -> Unit,
) {
    val app = NERIVAApp.instance
    val store = app.study
    val cookieGeneration by app.cookieJar.generation.collectAsState()
    val owner by store.owners.collectAsState()
    val revision by store.revision.collectAsState()
    ScreenScaffold(stringResource(title), nav) { padding ->
        val id = owner
        val state = remember(id, revision, cookieGeneration) { id?.let { runCatching { store.read(it) }.getOrNull() } }
        Column(Modifier.padding(padding).fillMaxSize().padding(16.dp), Arrangement.spacedBy(12.dp)) {
            if (id == null || state == null) {
                Text(stringResource(R.string.request_failed))
                return@Column
            }
            key(id) {
                var failed by remember { mutableStateOf(false) }
                if (failed) Text(stringResource(R.string.study_error), color = MaterialTheme.colorScheme.error)
                content(id, state) { change ->
                    failed = runCatching { store.update(id, change) }.isFailure
                    !failed
                }
            }
        }
    }
}

@Composable
internal fun TravelScreen(nav: NavHostController) = StudyPage(nav, R.string.trip_title) { _, state, save ->
    val step = state.step
    val app = NERIVAApp.instance
    LaunchedEffect(Unit) {
        if (step == 0 && state.tripId.isEmpty() && save { it.startTrip() }) app.syncStudyEvents()
    }
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), Arrangement.spacedBy(14.dp)) {
        LinearProgressIndicator(progress = { step / 3f }, modifier = Modifier.fillMaxWidth())
        val card = travelCards.getOrNull(step)
        if (card == null) {
            Text(stringResource(R.string.trip_done), style = MaterialTheme.typography.headlineSmall)
            Button(onClick = {
                if (save { it.trackTrip("travel_scene") }) app.syncStudyEvents()
                nav.navigate(RoleplayScene.RESTAURANT.route)
            }) { Text(stringResource(R.string.trip_talk)) }
            if (runCatching { state.withTrip() }.isSuccess) {
                OutlinedButton(onClick = {
                    if (save { it.withTrip() }) nav.navigate(Screen.Offline.route)
                }) { Text(stringResource(R.string.trip_review)) }
            } else {
                Text(stringResource(R.string.trip_limit))
                OutlinedButton(onClick = { nav.navigate(Screen.Offline.route) }) { Text(stringResource(R.string.study_choose)) }
            }
            WordCardExport { travelCards.map { VocabularyItem(word = it.title, translation = it.answer) } }
            TextButton(onClick = { if (save { it.startTrip(restart = true) }) app.syncStudyEvents() }) { Text(stringResource(R.string.trip_reset)) }
        } else {
            var hint by remember(step) { mutableStateOf(false) }
            val prompts = listOf(R.string.trip_hotel, R.string.trip_train, R.string.trip_food)
            val choices = listOf(
                listOf("reservation", "menu", "platform"),
                listOf("menu", "ticket", "room"),
                listOf("platform", "reservation", "menu"),
            )
            Text(stringResource(prompts[step]), style = MaterialTheme.typography.titleMedium)
            Text(card.example.replace(card.title, "____"), style = MaterialTheme.typography.headlineSmall)
            choices[step].forEach { choice ->
                OutlinedButton(modifier = Modifier.fillMaxWidth(), onClick = {
                    if (choice != card.title) hint = true
                    else if (save { it.answerTravel(choice) } && step == travelCards.lastIndex) app.syncStudyEvents()
                }) { Text(choice) }
            }
            if (hint) Text(card.title + " — " + card.answer)
        }
    }
}

@Composable
internal fun OfflineScreen(nav: NavHostController, localOnly: Boolean = false) =
    StudyPage(nav, R.string.offline_decks) { owner, state, save ->
        val app = NERIVAApp.instance
        val actor by app.phrasebookAccounts.active.collectAsState()
        val active = actor?.takeIf { it.cacheOwner == owner }
        var editing by remember(active) { mutableStateOf(false) }
        if (editing && !localOnly && active != null) {
            key(active) {
                DeckPicker(active, state.cards, { editing = false }) { cards ->
                    if (app.phrasebookAccounts.active.value === active &&
                        save { it.copy(cards = cards, position = 0) }) editing = false
                }
            }
        } else {
            Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), Arrangement.spacedBy(12.dp)) {
                val card = state.cards.getOrNull(state.position)
                if (card == null) Text(stringResource(R.string.study_empty)) else {
                    var revealed by remember(card, state.position) { mutableStateOf(false) }
                    Text((state.position + 1).toString() + " / " + state.cards.size)
                    Text(card.title, style = MaterialTheme.typography.headlineSmall)
                    if (!revealed) {
                        Button(onClick = {
                            revealed = true
                            if (card in travelCards && state.step == travelCards.size && "travel_review" !in state.tracked) {
                                if (save { it.trackTrip("travel_review") } && !localOnly) app.syncStudyEvents()
                            }
                        }) { Text(stringResource(R.string.study_show)) }
                    } else {
                        Text(card.answer, style = MaterialTheme.typography.titleLarge)
                        if (card.example.isNotBlank()) Text(card.example)
                        listOf(true, false).forEach { knew ->
                            Button(onClick = {
                                if (revealed && save { it.grade(knew) }) {
                                    revealed = false
                                    if (!localOnly) app.syncStudy()
                                }
                            }) { Text(stringResource(if (knew) R.string.study_yes else R.string.study_no)) }
                        }
                    }
                }
                if (state.pending.isNotEmpty()) {
                    Text(stringResource(R.string.study_pending, state.pending.size))
                    if (!localOnly) TextButton(onClick = app::syncStudy) { Text(stringResource(R.string.study_sync)) }
                }
                if (!localOnly) OutlinedButton(onClick = { editing = true }, enabled = active != null) { Text(stringResource(R.string.study_choose)) }
            }
        }
    }

@Composable
private fun ColumnScope.DeckPicker(
    actor: PhrasebookActor, saved: List<StudyCard>, cancel: () -> Unit, onSave: (List<StudyCard>) -> Unit,
) {
    val app = NERIVAApp.instance
    var options by remember { mutableStateOf(saved) }
    var selected by remember { mutableStateOf(saved.map { it.id }.toSet()) }
    var failed by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(true) }
    var refresh by remember { mutableIntStateOf(0) }
    LaunchedEffect(refresh) {
        loading = true
        failed = false
        try {
            val phrases = app.phrasebookRepo.loadForStudy(actor)
            val words = studyWords { page ->
                check(app.phrasebookAccounts.active.value === actor)
                app.apiClient.vocabulary(page, 10)
            }
            if (app.phrasebookAccounts.active.value === actor && app.study.owner == actor.cacheOwner) {
                options = (studyCards(phrases, words) + saved).distinctBy { it.id }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            failed = true
        } finally {
            loading = false
        }
    }
    Text(stringResource(R.string.study_source))
    if (loading) LinearProgressIndicator()
    if (failed) {
        Text(stringResource(R.string.request_failed))
        TextButton(onClick = { refresh++ }) { Text(stringResource(R.string.retry)) }
    }
    if (!loading && !failed && options.isEmpty()) Text(stringResource(R.string.study_none))
    LazyColumn(Modifier.weight(1f)) {
        items(options, key = { it.id }) { item ->
            val checked = item.id in selected
            val enabled = checked || selected.size < 100
            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(
                value = checked, enabled = enabled, role = Role.Checkbox,
                onValueChange = { selected = if (it) selected + item.id else selected - item.id },
            ), verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked, onCheckedChange = null, enabled = enabled)
                Text(item.title + " — " + item.answer, Modifier.padding(8.dp))
            }
        }
    }
    Row {
        Button(enabled = !loading && options.isNotEmpty(), onClick = { onSave(options.filter { it.id in selected }) }) {
            Text(stringResource(R.string.study_save, selected.size))
        }
        TextButton(onClick = cancel) { Text(stringResource(R.string.cancel)) }
    }
}
