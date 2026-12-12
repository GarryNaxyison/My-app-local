package ru.neriva.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import ru.neriva.app.NERIVAApp
import ru.neriva.app.R
import ru.neriva.app.data.repo.WeeklyExample
import ru.neriva.app.data.api.ProgressResponse

internal fun ProgressResponse.weekEnding(deviceToday: LocalDate): LocalDate =
    habitToday?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: deviceToday

internal fun ProgressResponse.trainingWeek(today: LocalDate): List<Boolean>? = habitLog?.let { log ->
    (6L downTo 0L).map { offset ->
        val day = log[today.minusDays(offset).toString()]
        day != null && (day.complete || day.lessons > 0 || day.practice > 0 || day.voice > 0)
    }
}

@Composable
internal fun WeeklySummary(progress: ProgressResponse, recent: Int?) {
    val today = progress.weekEnding(LocalDate.now())
    val week = progress.trainingWeek(today)
    val example = remember(progress.accountCode, progress.language, recent) {
        runCatching {
            WeeklyExample.read(NERIVAApp.instance.encryptedPrefs, progress.accountCode, progress.language)
        }.getOrNull()
    }
    if (week == null && recent == null && example == null) return
    val locale = LocalConfiguration.current.locales[0]
    val calendarDate = DateTimeFormatter.ofPattern("d MMM", locale)
    val fullDay = DateTimeFormatter.ofLocalizedDate(java.time.format.FormatStyle.FULL).withLocale(locale)
    val colors = MaterialTheme.colorScheme
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(stringResource(R.string.weekly_rhythm), style = MaterialTheme.typography.titleMedium)
            if (week != null) {
                Text(
                    "${today.minusDays(6).format(calendarDate)} – ${today.format(calendarDate)}",
                    style = MaterialTheme.typography.bodySmall,
                )
                Text(stringResource(R.string.weekly_training_count, week.count { it }))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    week.forEachIndexed { index, trained ->
                        val day = today.minusDays(6L - index)
                        val label = stringResource(
                            if (trained) R.string.weekly_active_day else R.string.weekly_rest_day,
                            day.format(fullDay),
                        )
                        Surface(
                            modifier = Modifier.weight(1f).clearAndSetSemantics { contentDescription = label },
                            shape = MaterialTheme.shapes.medium,
                            color = if (trained) colors.primary else colors.surface,
                        ) {
                            Column(Modifier.padding(vertical = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(day.dayOfMonth.toString(), style = MaterialTheme.typography.labelMedium)
                                Text(if (trained) "✓" else "–", style = MaterialTheme.typography.labelLarge)
                            }
                        }
                    }
                }
            }
            recent?.let { Text(stringResource(R.string.transfer_recent, it)) }
            if (example != null && recent != 0) {
                HorizontalDivider()
                Text(stringResource(R.string.weekly_example), style = MaterialTheme.typography.labelLarge)
                Text(example, style = MaterialTheme.typography.titleMedium)
            }
        }
    }
}
