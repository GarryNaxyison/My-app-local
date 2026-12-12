package ru.neriva.app.ui.screens

import ru.neriva.app.R

import androidx.compose.ui.res.stringResource

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import ru.neriva.app.NERIVAApp
import ru.neriva.app.data.api.ProgressResponse

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DashboardScreen(navController: androidx.navigation.NavHostController) {
    Scaffold(topBar = {
        TopAppBar(
            title = { Text(stringResource(R.string.dashboard)) },
            navigationIcon = { IconButton(onClick = { navController.popBackStack() }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, ru.neriva.app.NERIVAApp.instance.getString(R.string.back)) } }
        )
    }) { padding ->
        LearningProgressContent(padding, navController) { p ->
            Text(stringResource(R.string.progress_without_leaderboard), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            HorizontalDivider()
            StatRow(ru.neriva.app.NERIVAApp.instance.getString(R.string.xp_gained_label), "${p.xp}")
            StatRow(ru.neriva.app.NERIVAApp.instance.getString(R.string.level_label), "${p.xpLevel} — ${p.xpTitle ?: ""}")
            HorizontalDivider()
            Text(stringResource(R.string.activity), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            StatRow(ru.neriva.app.NERIVAApp.instance.getString(R.string.lessons_completed), "${p.lessonCount}")
            StatRow(ru.neriva.app.NERIVAApp.instance.getString(R.string.practices_total), "${p.practiceCount}")
            StatRow(ru.neriva.app.NERIVAApp.instance.getString(R.string.word_game), "${p.wordGameCount}")
            StatRow(ru.neriva.app.NERIVAApp.instance.getString(R.string.words_learned), "${p.learnedWords}")
            StatRow(ru.neriva.app.NERIVAApp.instance.getString(R.string.mistakes), "${p.mistakes}")
            p.streak?.let { StatRow(ru.neriva.app.NERIVAApp.instance.getString(R.string.habit_calendar), "$it") }
            HorizontalDivider()
            if (p.premium) {
                Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.tertiaryContainer)) {
                    Text(stringResource(R.string.premium), Modifier.padding(16.dp), fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

@Composable
internal fun LearningProgressContent(
    padding: PaddingValues,
    navController: androidx.navigation.NavHostController,
    content: @Composable (ProgressResponse) -> Unit,
) {
    val repo = NERIVAApp.instance.sessionRepo
    var attempt by remember { mutableIntStateOf(0) }
    var loading by remember(attempt) { mutableStateOf(true) }
    var progress by remember(attempt) { mutableStateOf<ProgressResponse?>(null) }
    var recent by remember(attempt) { mutableStateOf<Int?>(null) }
    LaunchedEffect(attempt) {
        try {
            progress = repo.getProgress()
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            progress = null
        } finally {
            loading = false
        }
    }
    LaunchedEffect(attempt) {
        try {
            recent = repo.getTransferProgress().recent
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            recent = null
        }
    }
    Column(
        Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        val current = progress
        when {
            loading -> CircularProgressIndicator(Modifier.align(Alignment.CenterHorizontally))
            current == null -> {
                Text(stringResource(R.string.progress_load_failed))
                OutlinedButton(onClick = { attempt++ }) { Text(stringResource(R.string.retry)) }
            }
            else -> {
                key(current.accountCode, current.language) {
                    WeeklySummary(current, recent)
                    TodayReview(current.premium, !current.activeLessonPrompt.isNullOrBlank()) {
                        navController.navigate(it) { launchSingleTop = true }
                    }
                }
                content(current)
            }
        }
    }
}

@Composable
private fun StatRow(label: String, value: String) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, style = MaterialTheme.typography.bodyMedium)
        Text(value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
    }
}
