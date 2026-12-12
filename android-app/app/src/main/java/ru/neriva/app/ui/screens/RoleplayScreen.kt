package ru.neriva.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavHostController
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import retrofit2.HttpException
import ru.neriva.app.NERIVAApp
import ru.neriva.app.R
import ru.neriva.app.data.model.UserProfile
import ru.neriva.app.data.repo.PracticeRepository

internal class RoleplayViewModel : ViewModel() {
    var profile by mutableStateOf<UserProfile?>(null)
        private set
    var turns by mutableStateOf(emptyList<SceneTurn>())
        private set
    var input by mutableStateOf("")
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<Int?>(null)
        private set

    init { loadProfile() }

    fun loadProfile() {
        if (busy) return
        request(R.string.scene_load_error) {
            profile = requireNotNull(NERIVAApp.instance.sessionRepo.getSession().user)
        }
    }

    fun send(scene: RoleplayScene) {
        val user = profile ?: return
        val line = input.trim()
        if (busy || line.isBlank()) return
        request(R.string.scene_send_error) {
            val repo = PracticeRepository(NERIVAApp.instance.apiClient)
            val reply = repo.send(scene.prompt(user, line, turns.lastOrNull())).message.orEmpty().trim()
            check(reply.isNotEmpty())
            turns = turns + SceneTurn(line, reply)
            input = ""
        }
    }

    private fun request(failure: Int, action: suspend () -> Unit) {
        busy = true
        error = null
        viewModelScope.launch {
            try {
                action()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (e: Exception) {
                error = if (e is HttpException && e.code() == 429) R.string.scene_limit else failure
            } finally {
                busy = false
            }
        }
    }
}

@Composable
internal fun RoleplayScreen(navController: NavHostController, scene: RoleplayScene) {
    val vm: RoleplayViewModel = viewModel()
    val list = rememberLazyListState()
    val english = vm.profile?.learningLanguage == "en"
    val guided = english && scene == RoleplayScene.RESTAURANT
    val reached = scene.orderReached(vm.profile?.learningLanguage, vm.turns)
    var hint by rememberSaveable(scene.id) { mutableIntStateOf(0) }
    LaunchedEffect(vm.turns.size) {
        if (vm.turns.isNotEmpty()) list.scrollToItem(vm.turns.size)
    }
    ScreenScaffold(stringResource(scene.title), navController) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().imePadding().padding(horizontal = 16.dp)) {
            LazyColumn(
                Modifier.weight(1f).fillMaxWidth(), state = list,
                verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(vertical = 12.dp),
            ) {
                item {
                    Text(stringResource(scene.description), color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (english) {
                        Spacer(Modifier.height(12.dp))
                        Text(scene.opening, style = MaterialTheme.typography.titleMedium)
                    }
                }
                items(vm.turns) { turn ->
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Surface(
                            Modifier.align(Alignment.End).widthIn(max = 400.dp),
                            shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.primaryContainer,
                        ) { Text(turn.learner, Modifier.padding(14.dp)) }
                        Text(turn.character, Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                    }
                }
                if (guided) item {
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            val label = when {
                                reached -> R.string.scene_success
                                vm.turns.isNotEmpty() -> R.string.scene_retry
                                else -> R.string.scene_goal
                            }
                            Text(stringResource(label), Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                                style = MaterialTheme.typography.titleMedium)
                            if (!reached) {
                                if (hint > 0) Text(if (hint == 1) "Could I have…" else "Could I have the soup, please?")
                                if (hint < 2) {
                                    TextButton(onClick = { hint++ }) {
                                        Text(stringResource(if (hint == 0) R.string.transfer_hint else R.string.transfer_example))
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if (vm.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            vm.error?.let { error ->
                Text(stringResource(error), color = MaterialTheme.colorScheme.error)
                if (vm.profile == null) OutlinedButton(onClick = vm::loadProfile) { Text(stringResource(R.string.retry)) }
            }
            if (vm.profile != null) {
                Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = vm.input, onValueChange = { vm.input = it },
                        modifier = Modifier.weight(1f), maxLines = 3, readOnly = vm.busy,
                        label = { Text(stringResource(R.string.type_answer)) },
                    )
                    IconButton(onClick = { vm.send(scene) }, enabled = vm.input.isNotBlank() && !vm.busy) {
                        Icon(Icons.AutoMirrored.Filled.Send, stringResource(R.string.send))
                    }
                }
            }
        }
    }
}
