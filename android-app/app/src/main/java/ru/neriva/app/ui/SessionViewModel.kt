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
                if (!app.phrasebookAccounts.activate(token, owner, session.notesOwner(cookie), cookie, ::isCurrent) ||
                    app.phrasebookCookie() != cookie
                ) return@launch
                app.study.activate(app.phrasebookAccounts.active.value)
                if (session.authenticated) app.syncStudy()
                _state.value = SessionUiState(isLoading = false, isLoggedIn = session.authenticated, session = session)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (e: Exception) {
                if (!isCurrent()) return@launch
                if ((e as? HttpException)?.code() == 401) {
                    if (!app.phrasebookAccounts.activate(token, null, null, "", ::isCurrent)) return@launch
                    app.study.clearActive()
                }
                _state.value = SessionUiState(isLoading = false, isLoggedIn = false, error = e.message)
            }
        }
    }

    fun refresh() = checkSession()

    suspend fun updateLearningFocus(focus: String) {
        val token = app.phrasebookAccounts.checkToken() ?: return
        val actor = app.phrasebookAccounts.active.value ?: return
        val session = app.sessionRepo.updateSettings(learningFocus = focus.trim())
        if (app.phrasebookAccounts.canApply(token) && app.phrasebookAccounts.active.value === actor &&
            app.phrasebookCookie() == actor.cookie
        ) {
            _state.value = SessionUiState(isLoading = false, isLoggedIn = session.authenticated, session = session)
        }
    }

    suspend fun logout(): Boolean {
        val actor = app.phrasebookAccounts.active.value ?: return false
        val change = app.phrasebookAccounts.beginVerifiedChange(actor, app::phrasebookCookie) ?: return false
        try {
            app.study.clearActive(actor)
            app.authRepo.logout(actor)
        } finally {
            app.clearMatchingSession(actor.cookie)
            app.phrasebookAccounts.finish(change)
            if (replacementSession(actor.cookie, app.phrasebookCookie())) checkSession()
            else _state.value = SessionUiState(isLoading = false, isLoggedIn = false)
        }
        return !replacementSession(actor.cookie, app.phrasebookCookie())
    }

    fun deleteAccount(password: String) {
        if (_state.value.isDeletingAccount) return
        val actor = app.phrasebookAccounts.active.value
        viewModelScope.launch {
            val change = actor?.let { app.phrasebookAccounts.beginVerifiedChange(it, app::phrasebookCookie) }
            if (change == null) {
                _state.value = _state.value.copy(deleteAccountError = R.string.delete_account_sign_in)
                return@launch
            }
            _state.value = _state.value.copy(isDeletingAccount = true, deleteAccountError = null)
            var completed = false
            var restored = false
            try {
                app.study.clearActive(actor)
                try {
                    app.authRepo.deleteAccount(actor, password)
                    completed = true
                } catch (error: CancellationException) {
                    restored = true
                    throw error
                } catch (error: Exception) {
                    val code = (error as? HttpException)?.code()
                    restored = code != 401
                    if (code == 401) app.clearMatchingSession(actor.cookie)
                    if (!replacementSession(actor.cookie, app.phrasebookCookie())) {
                        val message = when (code) {
                            401 -> R.string.delete_account_sign_in
                            403 -> R.string.delete_account_wrong_password
                            429 -> R.string.delete_account_rate_limit
                            else -> R.string.delete_account_failed
                        }
                        _state.value = _state.value.copy(isDeletingAccount = false, deleteAccountError = message)
                    }
                    return@launch
                }
                val cleaned = withContext(NonCancellable + Dispatchers.IO) {
                    var oldFiles = emptyList<java.io.File>()
                    app.clearMatchingSession(actor.cookie) {
                        // Snapshot existing unique temp names while the original cookie is still protected.
                        oldFiles = app.cacheDir.listFiles().orEmpty().filter { file ->
                            file.isFile && (ru.neriva.app.audio.isVoiceCacheFile(file.name) ||
                                listOf("tts", "reply", "tool-image").any(file.name::startsWith))
                        }
                    }
                    val studyCleared = runCatching { app.study.deleteProfile(actor.cacheOwner) }.isSuccess
                    val notesCleared = runCatching { app.phrasebookRepo.clearProfile(actor.cacheOwner) }.isSuccess
                    val filesCleared = oldFiles.map { it.delete() || !it.exists() }.all { it }
                    studyCleared && notesCleared && filesCleared
                }
                if (!replacementSession(actor.cookie, app.phrasebookCookie())) {
                    _state.value = SessionUiState(
                        isLoading = false, isLoggedIn = false, accountDeleted = true, accountCleanupFailed = !cleaned,
                    )
                }
            } finally {
                val present = app.phrasebookCookie()
                app.phrasebookAccounts.finish(change, present.takeIf { !completed && restored && it == actor.cookie })
                val restoredActor = app.phrasebookAccounts.active.value
                if (restoredActor != null) app.study.activate(restoredActor)
                if (replacementSession(actor.cookie, present)) {
                    _state.value = SessionUiState()
                    checkSession()
                }
            }
        }
    }
}

internal fun replacementSession(originalCookie: String, currentCookie: String): Boolean =
    currentCookie.isNotEmpty() && currentCookie != originalCookie
