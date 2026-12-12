package ru.neriva.app.ui.screens

import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import ru.neriva.app.NERIVAApp
import ru.neriva.app.R
import ru.neriva.app.data.api.LearningReview
import ru.neriva.app.data.model.UserProfile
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
internal fun TodayReview(user: UserProfile, navigate: (String) -> Unit) {
    val review by produceState<LearningReview?>(null) {
        try {
            value = nextReview(NERIVAApp.instance.apiClient.learningReviews().items)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            value = null
        }
    }
    val item = review ?: return
    val mistake = item.source == "mistake"
    val active = !user.activeLessonPrompt.isNullOrBlank()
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
            if (item.canStart(user.premium, active)) {
                OutlinedButton(onClick = {
                    navigate(if (mistake) "review/mistake/${Uri.encode(item.id)}"
                        else "review/tutor/${Uri.encode(item.lessonId)}")
                }) {
                    Text(stringResource(if (mistake) R.string.today_review_fix else R.string.today_review_repeat))
                }
            }
        }
    }
}
