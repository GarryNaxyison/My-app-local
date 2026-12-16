package ru.neriva.app.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavHostController
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import ru.neriva.app.NERIVAApp
import ru.neriva.app.R
import ru.neriva.app.ui.SessionViewModel
import ru.neriva.app.data.model.UserProfile
import ru.neriva.app.ui.components.NerivaAction
import ru.neriva.app.ui.components.nerivaWingCover

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(navController: NavHostController) {
    val vm: SessionViewModel = viewModel()
    val state by vm.state.collectAsState()
    val user = state.session?.user
    LaunchedEffect(Unit) {
        if (state.session != null && !state.isLoading) vm.refresh()
    }
    val colors = MaterialTheme.colorScheme
    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Image(painterResource(R.drawable.neriva_brand_symbol), null, Modifier.width(36.dp))
                        Text(stringResource(R.string.today), style = MaterialTheme.typography.headlineMedium)
                    }
                },
                actions = {
                    user?.let { LearningTopicAction(it.learningFocus.orEmpty(), vm::updateLearningFocus) }
                    IconButton(onClick = { navController.navigate("bug-report") }) {
                        Icon(Icons.Outlined.BugReport, stringResource(R.string.send_report))
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
            )
        },
    ) { padding ->
        Box(
            Modifier.fillMaxSize().padding(padding).verticalScroll(rememberScrollState()),
            contentAlignment = Alignment.TopCenter,
        ) {
            Column(
                Modifier.widthIn(max = 860.dp).fillMaxWidth().padding(horizontal = 18.dp).padding(top = 8.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(20.dp),
            ) {
                if (user != null) {
                    TodayCover(user) { navController.navigate(it) }
                    TodayPath(user) { navController.navigate(it) }
                    if (!state.isLoading && state.isLoggedIn == true) {
                        if (user.learningLanguage == "en" && user.interfaceLanguage == "ru") {
                            OutlinedButton(
                                onClick = { navController.navigate("travel-practice") },
                                modifier = Modifier.fillMaxWidth(),
                            ) { Text(stringResource(R.string.trip_title)) }
                        }
                        key(state.session?.account?.login, user.learningLanguage) {
                            TodayReview(user.premium, !user.activeLessonPrompt.isNullOrBlank(),
                                textTransferProfile = user.learningLanguage to user.interfaceLanguage) {
                                navController.navigate(it) { launchSingleTop = true }
                            }
                        }
                    }
                } else if (state.isLoading) {
                    LinearProgressIndicator(Modifier.fillMaxWidth())
                } else {
                    OutlinedButton(onClick = vm::refresh) { Text(stringResource(R.string.retry)) }
                }
                LearningShortcuts { navController.navigate(it) }
                Surface(shape = MaterialTheme.shapes.large, color = colors.surface) {
                    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text(stringResource(R.string.progress), style = MaterialTheme.typography.titleLarge)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            StatItem("XP", user?.xp ?: 0, Modifier.weight(1f))
                            StatItem(stringResource(R.string.level_label), user?.xpLevel ?: 0, Modifier.weight(1f))
                            StatItem(stringResource(R.string.words), user?.learnedWords ?: 0, Modifier.weight(1f))
                        }
                        LearningProgress(user?.xpCurrent ?: 0, user?.xpNeeded ?: 0)
                        HorizontalDivider(color = colors.outline)
                        Text(stringResource(R.string.learning_activity), style = MaterialTheme.typography.titleMedium)
                        LimitRow(stringResource(R.string.lessons_today), user?.lessonsToday ?: 0, user?.lessonLimit ?: 0)
                        LimitRow(stringResource(R.string.practice_today), user?.practiceToday ?: 0, user?.practiceLimit ?: 0)
                        if ((user?.voiceLimit ?: 0) > 0) {
                            LimitRow(stringResource(R.string.voices_today), user?.voiceToday ?: 0, user?.voiceLimit ?: 0)
                        }
                    }
                }
                DailyBonus(onClaimed = { vm.refresh() })
            }
        }
    }
}

internal fun todayDestination(user: UserProfile): String = when {
    !user.activeLessonPrompt.isNullOrBlank() -> "lesson"
    user.premium -> "tutor"
    user.lessonsToday == 0 && user.lessonLimit > 0 -> "lesson"
    user.practiceToday == 0 && user.practiceLimit > 0 -> "practice"
    user.mistakes > 0 -> "mistakes"
    else -> "words"
}

@Composable
private fun TodayCover(user: UserProfile, open: (String) -> Unit) {
    val next = todayDestination(user)
    val resume = !user.activeLessonPrompt.isNullOrBlank()
    val (title, action) = when (next) {
        "practice" -> R.string.today_practice to R.string.today_start_practice
        "mistakes" -> R.string.today_mistakes to R.string.today_start_mistakes
        "words" -> R.string.today_words to R.string.today_start_words
        "tutor" -> R.string.ai_tutor to R.string.tutor_continue
        else -> when {
            resume -> R.string.new_lesson to R.string.tutor_continue
            user.lessonCount == 0 -> R.string.today_first to R.string.home_start_lesson
            else -> R.string.new_lesson to R.string.home_start_lesson
        }
    }
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(26.dp)).nerivaWingCover().padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(listOfNotNull(user.learningLanguage?.uppercase(), user.level, stringResource(R.string.today_next))
                .joinToString("  ·  "), Modifier.weight(1f), color = Color(0xFFD1DAFF), style = MaterialTheme.typography.labelLarge)
            Image(painterResource(R.drawable.neriva_brand_symbol), null, Modifier.width(52.dp))
        }
        Text(stringResource(title), style = MaterialTheme.typography.headlineLarge, color = Color.White)
        val subject = if (resume) user.activeLessonPrompt else user.learningFocus
        if (!subject.isNullOrBlank()) {
            Text(subject.trim(), maxLines = 2, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                color = Color(0xFFE8EBFF), style = MaterialTheme.typography.bodyMedium)
        }
        NerivaAction(label = stringResource(action), onClick = { open(next) }, onCover = true)
    }
}

@Composable
private fun TodayPath(user: UserProfile, open: (String) -> Unit) {
    val next = todayDestination(user)
    val colors = MaterialTheme.colorScheme
    val steps = listOf(
        (if (user.premium && user.activeLessonPrompt.isNullOrBlank()) "tutor" else "lesson") to R.string.new_lesson,
        "practice" to R.string.practice,
        if (user.mistakes > 0) "mistakes" to R.string.mistakes else "words" to R.string.words,
    )
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(R.string.today_path), style = MaterialTheme.typography.titleMedium)
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            steps.forEachIndexed { i, (route, label) ->
                val active = route == next
                val done = !active && ((i == 0 && user.lessonsToday > 0) || (i == 1 && user.practiceToday > 0))
                Surface(onClick = { open(route) }, modifier = Modifier.weight(1f).fillMaxHeight(),
                    color = if (active) colors.primaryContainer else colors.surface,
                    shape = MaterialTheme.shapes.medium) {
                    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        if (done) Icon(Icons.Outlined.CheckCircle, stringResource(R.string.done), Modifier.size(20.dp), tint = colors.primary)
                        else Text("0${i + 1}", style = MaterialTheme.typography.labelLarge, color = colors.primary)
                        Text(stringResource(label), style = MaterialTheme.typography.titleSmall)
                    }
                }
            }
        }
    }
}

private data class Shortcut(val route: String, val label: Int, val icon: ImageVector)

private val homeShortcuts = listOf(
    Shortcut("games", R.string.learning_games, Icons.Outlined.Extension),
    Shortcut("roleplay-scenarios", R.string.roleplay, Icons.Outlined.TheaterComedy),
    Shortcut("pronunciation", R.string.pronunciation, Icons.Outlined.RecordVoiceOver),
    Shortcut("tools", R.string.tools, Icons.Outlined.Tune),
)

@Composable
private fun LearningShortcuts(onOpen: (String) -> Unit) {
    val colors = MaterialTheme.colorScheme
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(stringResource(R.string.home_learning_shortcuts), style = MaterialTheme.typography.headlineSmall)
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val columns = if (maxWidth >= 600.dp) 4 else 2
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                homeShortcuts.chunked(columns).forEach { tiles ->
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        tiles.forEach { tile ->
                            Surface(
                                onClick = { onOpen(tile.route) },
                                modifier = Modifier.weight(1f).heightIn(min = 64.dp),
                                shape = MaterialTheme.shapes.medium,
                                color = colors.surface,
                            ) {
                                Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Icon(tile.icon, null, Modifier.size(20.dp), tint = colors.primary)
                                    Text(stringResource(tile.label), style = MaterialTheme.typography.titleSmall)
                                }
                            }
                        }
                        repeat(columns - tiles.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
            }
        }
    }
}

@Composable
private fun StatItem(label: String, value: Number, modifier: Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(value.toString(), style = MaterialTheme.typography.headlineSmall)
        Text(label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun LearningProgress(used: Int, limit: Int) {
    val fraction by animateFloatAsState(
        targetValue = if (limit > 0) (used.toFloat() / limit).coerceIn(0f, 1f) else 0f,
        label = "learningProgress",
    )
    LinearProgressIndicator(
        progress = { fraction }, modifier = Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(4.dp)),
        trackColor = MaterialTheme.colorScheme.surfaceVariant,
    )
}

@Composable
private fun LimitRow(label: String, used: Int, limit: Int) {
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
            Text("$used / $limit", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        LearningProgress(used, limit)
    }
}

@Composable
private fun DailyBonus(onClaimed: () -> Unit) {
    var claiming by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val claimed = stringResource(R.string.bonus_claimed)
    Surface(shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.surface) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(Icons.Outlined.Star, null, tint = MaterialTheme.colorScheme.primary)
                Text(stringResource(R.string.claim_daily_bonus), Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                FilledTonalButton(
                    onClick = {
                        claiming = true
                        scope.launch {
                            try {
                                val res = NERIVAApp.instance.sessionRepo.claimDailyBonus()
                                result = res.xp?.let { "+$it XP" } ?: claimed
                                onClaimed()
                            } catch (e: CancellationException) {
                                throw e
                            } catch (e: Exception) {
                                result = e.message
                            } finally {
                                claiming = false
                            }
                        }
                    },
                    enabled = !claiming,
                    modifier = Modifier.heightIn(min = 48.dp),
                ) {
                    AnimatedContent(claiming, label = "bonusStatus") { busy ->
                        if (busy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                        else Text(stringResource(R.string.home_claim_bonus))
                    }
                }
            }
            result?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
        }
    }
}
