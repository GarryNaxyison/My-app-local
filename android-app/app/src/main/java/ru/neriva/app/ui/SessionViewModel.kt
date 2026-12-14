package ru.neriva.app.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import retrofit2.HttpException
import ru.neriva.app.NERIVAApp
import ru.neriva.app.R
import ru.neriva.app.data.repo.studyOwner
import ru.neriva.app.data.model.SessionData

data class SessionUiState(
    val isLoading: Boolean = true,
    val isLoggedIn: Boolean? = null,
    val session: SessionData? = null,
    val error: String? = null,
    val isDeletingAccount: Boolean = false,
    val accountDeleted: Boolean = false,
    val accountCleanupFailed: Boolean = false,
    val deleteAccountError: Int? = null,
)

class SessionViewModel : ViewModel() {

    private val app get() = NERIVAApp.instance
    private val _state = MutableStateFlow(SessionUiState())
    val state: StateFlow<SessionUiState> = _state.asStateFlow()

    init { checkSession() }

    fun checkSession() {
        viewModelScope.launch {
            _state.value = _state.value.copy(isLoading = true, error = null)
            try {
                val session = app.sessionRepo.getSession()
                app.study.activate(session.studyOwner())
                if (session.authenticated) app.syncStudy()
                _state.value = SessionUiState(isLoading = false, isLoggedIn = session.authenticated, session = session)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (e: Exception) {
                if ((e as? HttpException)?.code() == 401) app.study.clearActive()
                _state.value = SessionUiState(isLoading = false, isLoggedIn = false, error = e.message)
            }
        }
    }

    fun refresh() = checkSession()

    suspend fun updateLearningFocus(focus: String) {
        val session = app.sessionRepo.updateSettings(learningFocus = focus.trim())
        _state.value = SessionUiState(isLoading = false, isLoggedIn = session.authenticated, session = session)
    }

    suspend fun logout() {
        app.study.clearActive()
        app.authRepo.logout()
        app.cookieJar.clear()
        _state.value = SessionUiState(isLoading = false, isLoggedIn = false)
    }

    fun deleteAccount(password: String) {
        if (_state.value.isDeletingAccount) return
        _state.value = _state.value.copy(isDeletingAccount = true, deleteAccountError = null)
        viewModelScope.launch {
            try {
                app.authRepo.deleteAccount(password)
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                val message = when ((error as? HttpException)?.code()) {
                    401 -> R.string.delete_account_sign_in
                    403 -> R.string.delete_account_wrong_password
                    429 -> R.string.delete_account_rate_limit
                    else -> R.string.delete_account_failed
                }
                _state.value = _state.value.copy(isDeletingAccount = false, deleteAccountError = message)
                return@launch
            }
            val cleaned = withContext(NonCancellable + Dispatchers.IO) {
                app.cookieJar.clear()
                val clearedStudy = runCatching { app.study.clearActive(delete = true) }.isSuccess
                val clearedPhrasebook = runCatching { app.database.phrasebookDao().clear() }.isSuccess
                val files = app.cacheDir.listFiles().orEmpty().filter { file ->
                    file.isFile && (ru.neriva.app.audio.isVoiceCacheFile(file.name) ||
                        listOf("tts", "reply", "tool-image").any(file.name::startsWith))
                }
                val clearedFiles = files.map { it.delete() || !it.exists() }.all { it }
                clearedStudy && clearedPhrasebook && clearedFiles
            }
            _state.value = SessionUiState(
                isLoading = false, isLoggedIn = false, accountDeleted = true, accountCleanupFailed = !cleaned,
            )
        }
    }
}
