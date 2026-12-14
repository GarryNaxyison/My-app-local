package ru.neriva.app.ui.screens

import androidx.lifecycle.viewmodel.compose.viewModel
import ru.neriva.app.ui.nav.Screen
import ru.neriva.app.R

import androidx.compose.ui.res.stringResource

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.shape.RoundedCornerShape
import ru.neriva.app.ui.components.nerivaWingCover
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import ru.neriva.app.NERIVAApp
import ru.neriva.app.audio.AudioPlayer
import ru.neriva.app.ui.components.rememberMicrophone
import ru.neriva.app.data.repo.PracticeRepository

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PracticeScreen(navController: androidx.navigation.NavHostController) {
    val app = NERIVAApp.instance
    val repo = remember { PracticeRepository(app.apiClient) }
    val chat: PracticeChatState = viewModel()
    var input by chat.input
    val messages by chat.messages
    val loading = chat.busy
    val initialProfile by rememberVoiceProfile()
    val voiceProfile = chat.profile ?: initialProfile
    val microphone = rememberMicrophone({ chat.error = it }, chat::replaceClip)
    val focus = androidx.compose.ui.platform.LocalFocusManager.current
    LaunchedEffect(chat.replyAudio) {
        val url = chat.replyAudio ?: return@LaunchedEffect
        AudioPlayer.playUrl(url)
        chat.replyAudio = null
    }
    val isRecording = microphone.recording
    val listState = rememberLazyListState()
    var seenCount by androidx.compose.runtime.saveable.rememberSaveable { mutableIntStateOf(0) }
    LaunchedEffect(messages.size) {
        val added = messages.size > seenCount
        seenCount = messages.size
        if (added) listState.animateScrollToItem(messages.size)
    }
    fun practise(target: String) {
        focus.clearFocus()
        chat.profile = null
        navController.openPronunciation(target, PRACTICE_PRONUNCIATION_ROUTE)
    }
    ScreenScaffold(stringResource(R.string.practice), navController) { padding ->
        Column(modifier = Modifier.padding(padding).fillMaxSize()) {
            LazyColumn(
                state = listState,
                modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(vertical = 16.dp)
            ) {
                item(key = "practice-intro", contentType = "intro") {
                    Surface(shape = MaterialTheme.shapes.extraLarge, contentColor = Color.White) {
                        Text(
                            stringResource(R.string.practice_prompt),
                            Modifier.fillMaxWidth().nerivaWingCover().padding(20.dp),
                            style = MaterialTheme.typography.headlineSmall,
                        )
                    }
                    OutlinedButton(
                        onClick = { navController.navigate(Screen.TextPractice.route) },
                        enabled = !loading && !isRecording,
                        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                    ) { Text(stringResource(R.string.reading_title)) }
                }
                itemsIndexed(messages, key = { index, _ -> index }, contentType = { _, _ -> "message" }) { _, line ->
                    val isUser = line.role == "user"
                    val colors = MaterialTheme.colorScheme
                    Box(Modifier.fillMaxWidth().animateItem(), contentAlignment = if (isUser) Alignment.CenterEnd else Alignment.CenterStart) {
                        Surface(
                            modifier = Modifier.fillMaxWidth(.87f),
                            shape = if (isUser) RoundedCornerShape(20.dp, 20.dp, 5.dp, 20.dp)
                                else RoundedCornerShape(20.dp, 20.dp, 20.dp, 5.dp),
                            color = if (isUser) colors.primaryContainer else colors.surface,
                            contentColor = if (isUser) colors.onPrimaryContainer else colors.onSurface,
                        ) {
                            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(if (isUser) stringResource(R.string.you) else stringResource(R.string.ai_tutor), style = MaterialTheme.typography.labelMedium)
                                Text(line.text, style = MaterialTheme.typography.bodyMedium)
                                val canPractise = !loading && !isRecording && chat.clip == null
                                if (line.suggestions.isNotEmpty()) {
                                    PhraseNoteButton(line.suggestions, "practice", canPractise)
                                }
                                line.modelPhrase?.let { target ->
                                    OutlinedButton(enabled = canPractise, onClick = { practise(target) }) {
                                        Text(stringResource(R.string.practice_repeat_model))
                                    }
                                }
                                line.question?.let { target ->
                                    TextButton(enabled = canPractise, onClick = { practise(target) }) {
                                        Text(stringResource(R.string.practice_repeat_question))
                                    }
                                }
                            }
                        }
                    }
                }
                if (loading && chat.clip == null) item { Box(Modifier.fillMaxWidth(), Alignment.Center) { CircularProgressIndicator(modifier = Modifier.size(24.dp)) } }
            }
            if (chat.clip != null || isRecording) {
                Column(
                    Modifier.fillMaxWidth().weight(2f, fill = false).verticalScroll(rememberScrollState()).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    VoiceAllowance(voiceProfile)
                    VoiceRequestControls(chat, microphone, voiceProfile?.canRecord != false) {
                        chat.launchRequest {
                            chat.sendRecording(app.getString(R.string.voice_message)) { repo.sendVoice(it) }
                        }
                    }
                }
            } else {
                VoiceAllowance(voiceProfile)
                chat.error?.let { Text(stringResource(it), color = MaterialTheme.colorScheme.error) }
                Row(
                    modifier = Modifier.fillMaxWidth().imePadding().padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedTextField(
                        value = input, onValueChange = { input = it },
                        label = { Text(stringResource(R.string.input)) },
                        modifier = Modifier.weight(1f),
                        maxLines = 4,
                    )
                    Spacer(Modifier.width(8.dp))
                    FilledIconButton(
                        enabled = !loading && voiceProfile?.canRecord != false,
                        onClick = {
                            focus.clearFocus()
                            chat.replyAudio = null
                            AudioPlayer.get().stop()
                            microphone.toggle()
                        },
                    ) {
                        Icon(Icons.Default.Mic, stringResource(R.string.record_voice))
                    }
                    Spacer(Modifier.width(8.dp))
                    FilledIconButton(
                        enabled = input.isNotBlank() && !loading,
                        onClick = { chat.launchRequest { chat.sendText { repo.send(message = it) } } },
                    ) { Icon(Icons.AutoMirrored.Filled.Send, stringResource(R.string.send)) }
                }
            }
        }
    }
}
