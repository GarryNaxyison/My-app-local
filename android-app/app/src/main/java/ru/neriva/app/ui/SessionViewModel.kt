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
import ru.neriva.app.data.repo.notesOwner
import ru.neriva.app.data.repo.PhrasebookActor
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

    private var sessionCheck = 0L
    private var sessionActor: PhrasebookActor? = null

    init { checkSession() }

    fun checkSession() {
        val token = app.phrasebookAccounts.checkToken() ?: return
        val check = ++sessionCheck
        val cookie = app.phrasebookCookie()
        fun isCurrent() = check == sessionCheck && app.phrasebookAccounts.canApply(token) &&
            app.phrasebookCookie() == cookie
        viewModelScope.launch {
            if (!isCurrent()) return@launch
            _state.value = _state.value.copy(isLoading = true, error = null)
            try {
                val session = app.sessionRepo.getSession()
                if (!isCurrent()) return@launch
                val owner = session.studyOwner()
                if (!app.phrasebookAccounts.activate(token, owner, session.notesOwner(cookie), cookie)) return@launch
                sessionActor = app.phrasebookAccounts.active.value
                app.study.activate(owner)
                if (session.authenticated) app.syncStudy()
                _state.value = SessionUiState(isLoading = false, isLoggedIn = session.authenticated, session = session)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (e: Exception) {
                if (!isCurrent()) return@launch
                if ((e as? HttpException)?.code() == 401) {
                    if (!app.phrasebookAccounts.activate(token, null, null, "")) return@launch
                    sessionActor = null
                    app.study.clearActive()
                }
                _state.value = SessionUiState(isLoading = false, isLoggedIn = false, error = e.message)
            }
        }
    }

    fun refresh() = checkSession()

    suspend fun updateLearningFocus(focus: String) {
        val token = app.phrasebookAccounts.checkToken() ?: return
        val session = app.sessionRepo.updateSettings(learningFocus = focus.trim())
        if (app.phrasebookAccounts.canApply(token)) {
            _state.value = SessionUiState(isLoading = false, isLoggedIn = session.authenticated, session = session)
        }
    }

    suspend fun logout(): Boolean {
        val actor = sessionActor ?: return false
        val change = app.phrasebookAccounts.beginVerifiedChange(actor, app::phrasebookCookie) ?: return false
        try {
            app.authRepo.logout(actor)
        } finally {
            if (app.clearMatchingSession(actor.cookie) && app.study.owner == actor.owner) app.study.clearActive()
            sessionActor = null
            app.phrasebookAccounts.finish(change)
            _state.value = SessionUiState(isLoading = false, isLoggedIn = false)
        }
        return true
    }

    fun deleteAccount(password: String) {
        if (_state.value.isDeletingAccount) return
        val actor = sessionActor
        viewModelScope.launch {
            val change = actor?.let { app.phrasebookAccounts.beginVerifiedChange(it, app::phrasebookCookie) }
            if (change == null || actor == null) {
                _state.value = _state.value.copy(deleteAccountError = R.string.delete_account_sign_in)
                return@launch
            }
            _state.value = _state.value.copy(isDeletingAccount = true, deleteAccountError = null)
            var restoreCookie: String? = null
            try {
                try {
                    app.authRepo.deleteAccount(actor, password)
                } catch (error: CancellationException) {
                    throw error
                } catch (error: Exception) {
                    val code = (error as? HttpException)?.code()
                    if (code != 401) restoreCookie = app.phrasebookCookie()
                    val message = when (code) {
                        401 -> R.string.delete_account_sign_in
                        403 -> R.string.delete_account_wrong_password
                        429 -> R.string.delete_account_rate_limit
                        else -> R.string.delete_account_failed
                    }
                    _state.value = _state.value.copy(isDeletingAccount = false, deleteAccountError = message)
                    return@launch
                }
                val cleaned = withContext(NonCancellable + Dispatchers.IO) {
                    val localSessionCleared = app.clearMatchingSession(actor.cookie)
                    val clearedStudy = runCatching { app.study.deleteProfile(actor.owner) }.isSuccess
                    val clearedPhrasebook = runCatching { app.phrasebookRepo.clearProfile(actor.cacheOwner) }.isSuccess
                    val files = if (!localSessionCleared) emptyList() else app.cacheDir.listFiles().orEmpty().filter { file ->
                        file.isFile && (ru.neriva.app.audio.isVoiceCacheFile(file.name) ||
                            listOf("tts", "reply", "tool-image").any(file.name::startsWith))
                    }
                    val clearedFiles = files.map { it.delete() || !it.exists() }.all { it }
                    clearedStudy && clearedPhrasebook && clearedFiles
                }
                _state.value = SessionUiState(
                    isLoading = false, isLoggedIn = false, accountDeleted = true, accountCleanupFailed = !cleaned,
                )
            } finally {
                app.phrasebookAccounts.finish(change, restoreCookie)
                sessionActor = app.phrasebookAccounts.active.value
            }
        }
    }
}
