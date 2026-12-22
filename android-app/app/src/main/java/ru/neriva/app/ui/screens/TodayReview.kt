package ru.neriva.app.ui.screens

import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import ru.neriva.app.LanguageManager
import ru.neriva.app.NERIVAApp
import ru.neriva.app.R
import ru.neriva.app.data.api.LearningReview
import ru.neriva.app.data.api.lessonTextTransferCapability
import ru.neriva.app.data.repo.PhrasebookActor
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

internal fun nextReview(items: List<LearningReview>) = items.firstOrNull { item ->
    val supported = when (item.source) {
        "mistake" -> item.id.isNotBlank()
        "ai_tutor" -> item.lessonId.isNotBlank()
        else -> false
    }
    supported && (item.status == "due" || item.status == "upcoming") &&
        runCatching { Instant.parse(item.dueAt) }.isSuccess
}

internal fun LearningReview.canStart(premium: Boolean, activeLesson: Boolean) =
    status == "due" && !activeLesson && (source == "mistake" || (source == "ai_tutor" && premium))

@Composable
internal fun TodayReview(
    premium: Boolean,
    active: Boolean,
    textTransferProfile: Pair<String?, String?>? = null,
    navigate: (String) -> Unit,
) {
    val app = NERIVAApp.instance
    val context = LocalContext.current
    val actor by app.phrasebookAccounts.active.collectAsState()
    val languageGeneration by LanguageManager.languageGeneration.collectAsState()
    val profileLanguages by rememberUpdatedState(textTransferProfile)
    val activeLesson by rememberUpdatedState(active)
    val composeScope = rememberCoroutineScope()
    var revision by remember { mutableIntStateOf(0) }
    val renderedRevision = revision

    fun authenticatedScope(
        verified: PhrasebookActor? = app.phrasebookAccounts.active.value,
        generation: Long = LanguageManager.languageGeneration.value,
    ): TodayTextTransferScope? {
        if (verified == null || verified !== app.phrasebookAccounts.active.value ||
            generation != LanguageManager.languageGeneration.value ||
            verified.cacheOwner != app.study.owner || verified.cookie != app.phrasebookCookie()
        ) return null
        return TodayTextTransferScope(
            verified, LanguageManager.getLearningLanguage(context),
            LanguageManager.getInterfaceLanguage(context), generation,
        )
    }

    fun canAskForTransfer(scope: TodayTextTransferScope?): Boolean =
        scope?.supported == true && profileLanguages == (scope.learningLanguage to scope.interfaceLanguage)

    val renderedScope = if (textTransferProfile == null) null else authenticatedScope(actor, languageGeneration)
    val capable = canAskForTransfer(renderedScope)
    val review = key(renderedScope, capable, textTransferProfile != null, renderedRevision) {
        produceState<LearningReview?>(null) {
            try {
                if (textTransferProfile == null) {
                    value = nextReview(app.apiClient.learningReviews().items)
                } else if (renderedScope != null) {
                    val items = app.lessonTextRetryApi.transferReviews(renderedScope.actor.cookie,
                        if (capable) lessonTextTransferCapability else null).items
                    if (renderedRevision == revision && authenticatedScope() == renderedScope &&
                        canAskForTransfer(renderedScope) == capable
                    ) value = nextReview(items)
                } else {
                    // Older/generic behavior never requests a capability without a verified actor.
                    // Pin even this fallback to the same local auth generation and cookie.
                    val version = app.phrasebookAccounts.checkToken() ?: return@produceState
                    val cookie = app.phrasebookCookie().takeIf { it.isNotEmpty() } ?: return@produceState
                    val items = app.lessonTextRetryApi.transferReviews(cookie, null).items
                    if (renderedRevision == revision && app.phrasebookAccounts.canApply(version) &&
                        app.phrasebookCookie() == cookie && authenticatedScope() == null
                    ) value = nextReview(items)
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                value = null
            }
        }
    }

    val item = review.value ?: return
    val mistake = item.source == "mistake"
    val location = remember(item, renderedScope, capable, active) {
        renderedScope?.takeIf { capable && !active }?.let { todayTextTransferContext(item, it, Instant.now()) }
    }
    val transfer = remember(location, renderedRevision) { location?.let { TodayTextTransferSession(it) } }
    DisposableEffect(transfer) { onDispose { transfer?.dispose() } }

    fun currentLocation(): TodayTextTransferContext? {
        val live = authenticatedScope()
        return location?.takeIf {
            renderedRevision == revision && !activeLesson && live == it.scope &&
                canAskForTransfer(live) && review.value == item
        }
    }

    LaunchedEffect(transfer) {
        val expiresAt = location?.action?.expiresAt ?: return@LaunchedEffect
        while (Instant.now() < expiresAt) {
            val remaining = Duration.between(Instant.now(), expiresAt).toMillis()
            delay((remaining + 1L).coerceAtLeast(1L))
        }
        transfer?.reconcile(currentLocation())
    }

    Surface(shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.secondaryContainer) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(stringResource(if (item.status == "due") R.string.today_review_due else R.string.today_review_next),
                style = MaterialTheme.typography.titleMedium)
            if (item.title.isNotBlank()) Text(item.title)
            if (!mistake || item.status == "upcoming") {
                val date = DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
                    .withLocale(LocalConfiguration.current.locales[0]).withZone(ZoneId.systemDefault())
                Text(date.format(Instant.parse(item.dueAt)), style = MaterialTheme.typography.bodyMedium)
            }
            if (item.status == "due" && active) Text(stringResource(R.string.today_review_active))
            if (item.canStart(premium, active) && transfer?.accepted != true) {
                OutlinedButton(onClick = {
                    transfer?.dispose()
                    navigate(if (mistake) "review/mistake/${Uri.encode(item.id)}"
                        else "review/tutor/${Uri.encode(item.lessonId)}")
                }) {
                    Text(stringResource(if (mistake) R.string.today_review_fix else R.string.today_review_repeat))
                }
            }
            if (location != null && transfer != null) {
                if (transfer.opened && currentLocation() != null) {
                    TodayTextTransferPractice(
                        instruction = location.action.instruction,
                        practice = transfer,
                        onCheck = {
                            composeScope.launch {
                                transfer.check(::currentLocation, app.lessonTextRetryApi::checkTransfer)
                            }
                        },
                        onClose = {
                            val refresh = transfer.accepted || transfer.unavailable
                            transfer.close()
                            if (refresh) revision++
                        },
                    )
                } else if (transfer.available(currentLocation())) {
                    OutlinedButton(
                        onClick = { transfer.open(currentLocation()) },
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) { Text(stringResource(R.string.lesson_text_transfer_open)) }
                }
            }
        }
    }
}

@Composable
private fun TodayTextTransferPractice(
    instruction: String,
    practice: TodayTextTransferSession,
    onCheck: () -> Unit,
    onClose: () -> Unit,
) {
    if (!practice.unavailable) Text(instruction, style = MaterialTheme.typography.bodyMedium)
    if (!practice.accepted && !practice.unavailable) {
        Text(stringResource(R.string.lesson_text_transfer_send_hint), style = MaterialTheme.typography.bodySmall)
        OutlinedTextField(
            value = practice.draft,
            onValueChange = practice::edit,
            enabled = !practice.busy,
            label = { Text(stringResource(R.string.lesson_text_draft_label)) },
            modifier = Modifier.fillMaxWidth(),
            minLines = 2,
        )
    }
    if (!practice.accepted && !practice.unavailable) {
        OutlinedButton(
            onClick = onCheck,
            enabled = !practice.busy && practice.draft.canCheckLessonTextRetry(),
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        ) {
            Text(stringResource(if (practice.busy) R.string.lesson_checking else R.string.lesson_text_retry_check))
        }
    }
    val status = when {
        practice.unavailable -> R.string.lesson_text_transfer_unavailable
        practice.failed -> R.string.lesson_text_retry_connection
        else -> null
    }
    if (status != null) {
        Text(stringResource(status), modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            style = MaterialTheme.typography.bodyMedium)
    }
    practice.result?.let { result ->
        Column(Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
            Text(stringResource(if (result.outcome == LessonTextRetryOutcome.Accepted)
                R.string.lesson_text_retry_accepted else R.string.lesson_text_retry_not_checked),
                style = MaterialTheme.typography.titleSmall)
            Text(result.feedback, style = MaterialTheme.typography.bodyMedium)
        }
    }
    TextButton(onClick = onClose, modifier = Modifier.heightIn(min = 48.dp)) {
        Text(stringResource(if (practice.accepted || practice.unavailable) R.string.lesson_text_transfer_done
            else R.string.lesson_text_transfer_close))
    }
}
