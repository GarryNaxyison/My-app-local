package ru.neriva.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.platform.LocalConfiguration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import ru.neriva.app.R

internal val LessonTextCorrectionSaver = listSaver<LessonTextCorrection?, String>(
    save = { model -> model?.let { listOf(it.original, it.example, it.reason.orEmpty()) }.orEmpty() },
    restore = { saved -> LessonTextCorrection(saved[0], saved[1], saved[2].takeIf(String::isNotEmpty)) },
)

internal val LessonTextPracticeSaver = listSaver<LessonTextPractice, String>(
    save = { it.save() },
    restore = { LessonTextPractice.restore(it) },
)

internal data class LessonTextTransferEnrollmentUi(
    val dueAt: Instant?,
    val busy: Boolean,
    val failed: Boolean,
    val onEnroll: () -> Unit,
)

internal data class LessonTextRetryUi(
    val instruction: String,
    val busy: Boolean,
    val failed: Boolean,
    val result: LessonTextRetryFeedback?,
    val onCheck: (String) -> Unit,
    val enrollment: LessonTextTransferEnrollmentUi? = null,
)

@Composable
internal fun LessonTextCorrectionCard(
    answer: String,
    feedback: String,
    correction: LessonTextCorrection,
    practice: LessonTextPractice,
    retry: LessonTextRetryUi? = null,
    onPractice: (LessonTextPractice) -> Unit,
) {
    var whyOpen by rememberSaveable { mutableStateOf(false) }
    var fullOpen by rememberSaveable { mutableStateOf(false) }
    var moveFocusToEditor by remember { mutableStateOf(false) }
    val editorFocus = remember { FocusRequester() }

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.large,
        color = MaterialTheme.colorScheme.surface,
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(stringResource(R.string.lesson_text_your_answer), style = MaterialTheme.typography.labelLarge)
            Text(answer, style = MaterialTheme.typography.bodyLarge)
            Text(
                stringResource(R.string.lesson_text_try_example),
                modifier = Modifier.semantics { heading() },
                style = MaterialTheme.typography.titleMedium,
            )
            Text(
                stringResource(R.string.lesson_text_change_fragment, correction.original),
                style = MaterialTheme.typography.bodyMedium,
            )
            Text(correction.example, style = MaterialTheme.typography.bodyLarge)
            correction.reason?.let { reason ->
                TextButton(
                    onClick = { whyOpen = !whyOpen },
                    modifier = Modifier.heightIn(min = 48.dp),
                ) {
                    Text(stringResource(if (whyOpen) R.string.lesson_text_hide_reason else R.string.lesson_text_why))
                }
                if (whyOpen) Text(reason, style = MaterialTheme.typography.bodyMedium)
            }
            OutlinedButton(
                onClick = {
                    if (practice.isOpen) onPractice(practice.close()) else {
                        moveFocusToEditor = true
                        onPractice(practice.open(answer))
                    }
                },
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) {
                Text(stringResource(if (practice.isOpen) R.string.lesson_text_close_practice else R.string.lesson_text_practice))
            }
            if (practice.isOpen) {
                Text(
                    stringResource(if (retry == null) R.string.lesson_text_private_draft else R.string.lesson_text_retry_send_hint),
                    style = MaterialTheme.typography.bodyMedium,
                )
                retry?.let { Text(it.instruction, style = MaterialTheme.typography.bodyMedium) }
                OutlinedTextField(
                    value = practice.draft.orEmpty(),
                    enabled = retry?.busy != true && retry?.enrollment?.busy != true,
                    onValueChange = { onPractice(practice.edit(it)) },
                    label = { Text(stringResource(R.string.lesson_text_draft_label)) },
                    modifier = Modifier.fillMaxWidth().focusRequester(editorFocus),
                    minLines = 2,
                )
                if (retry != null) {
                    OutlinedButton(
                        onClick = { retry.onCheck(practice.draft.orEmpty()) },
                        enabled = !retry.busy && retry.enrollment?.busy != true && practice.draft.orEmpty().canCheckLessonTextRetry(),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) {
                        Text(stringResource(if (retry.busy) R.string.lesson_checking else R.string.lesson_text_retry_check))
                    }
                    if (retry.failed) {
                        Text(
                            stringResource(R.string.lesson_text_retry_connection),
                            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                    retry.result?.let { checked ->
                        Column(Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
                            Text(
                                stringResource(if (checked.outcome == LessonTextRetryOutcome.Accepted)
                                    R.string.lesson_text_retry_accepted else R.string.lesson_text_retry_not_checked),
                                style = MaterialTheme.typography.titleSmall,
                            )
                            Text(checked.feedback, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                    retry.enrollment?.let { LessonTextTransferEnrollmentControls(it) }
                }
                LaunchedEffect(moveFocusToEditor) {
                    if (moveFocusToEditor) {
                        editorFocus.requestFocus()
                        moveFocusToEditor = false
                    }
                }
            }
            TextButton(onClick = { fullOpen = !fullOpen }, modifier = Modifier.heightIn(min = 48.dp)) {
                Text(stringResource(if (fullOpen) R.string.lesson_text_hide_full else R.string.lesson_text_show_full))
            }
            if (fullOpen) Text(feedback, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

@Composable
private fun LessonTextTransferEnrollmentControls(state: LessonTextTransferEnrollmentUi) {
    val due = state.dueAt
    if (due != null) {
        val date = DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
            .withLocale(LocalConfiguration.current.locales[0]).withZone(ZoneId.systemDefault()).format(due)
        Text(
            stringResource(R.string.lesson_text_transfer_scheduled, date),
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            style = MaterialTheme.typography.bodyMedium,
        )
    } else {
        Text(stringResource(R.string.lesson_text_transfer_enroll_hint), style = MaterialTheme.typography.bodyMedium)
        OutlinedButton(
            onClick = state.onEnroll,
            enabled = !state.busy,
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        ) {
            Text(stringResource(if (state.busy) R.string.lesson_text_transfer_scheduling else R.string.lesson_text_transfer_enroll))
        }
        if (state.failed) {
            Text(
                stringResource(R.string.lesson_text_transfer_schedule_failed),
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                style = MaterialTheme.typography.bodyMedium,
            )
        }
    }
}
