package ru.neriva.app.ui.screens

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.res.stringResource
import kotlinx.coroutines.CancellationException
import ru.neriva.app.NERIVAApp
import ru.neriva.app.R
import ru.neriva.app.data.api.SpeechProfile

@Composable
internal fun rememberVoiceProfile(active: Boolean = true): MutableState<SpeechProfile?> {
    val profile = remember(active) { mutableStateOf<SpeechProfile?>(null) }
    LaunchedEffect(active) {
        if (active) {
            try {
                val current = NERIVAApp.instance.apiClient.speechBudget().user
                if (profile.value == null) profile.value = current
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // Missing budget data must not block practice.
            }
        }
    }
    return profile
}

@Composable
internal fun VoiceAllowance(profile: SpeechProfile?) {
    if (profile?.premium == false) Text(stringResource(R.string.speech_premium))
    else profile?.remaining?.let {
        Text(stringResource(R.string.speech_remaining, it), style = MaterialTheme.typography.bodyMedium)
    }
}
