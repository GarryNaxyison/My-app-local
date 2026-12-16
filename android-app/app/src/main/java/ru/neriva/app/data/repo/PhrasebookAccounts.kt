package ru.neriva.app.data.repo

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import ru.neriva.app.data.model.SessionData

/** An operation belongs to a login, not just to the account name. */
internal class PhrasebookActor(
    val owner: String,
    val cacheOwner: String,
    val cookie: String,
) {
    val requests = Mutex()
}

internal class PhrasebookAccounts {
    private val current = MutableStateFlow<PhrasebookActor?>(null)
    val active = current.asStateFlow()
    val cacheBarrier = Mutex()
    private var revision = 0L
    private var transition: Change? = null

    @Synchronized fun checkToken(): Long? = if (transition != null) null else revision

    @Synchronized fun canApply(token: Long): Boolean = transition == null && token == revision

    suspend fun activate(token: Long, owner: String?, cacheOwner: String?, cookie: String): Boolean =
        cacheBarrier.withLock {
            synchronized(this) {
                if (!canApply(token)) return@synchronized false
                val actor = current.value
                if (owner.isNullOrBlank() || cacheOwner.isNullOrBlank() || cookie.isEmpty()) {
                    if (actor != null) revision++
                    current.value = null
                } else if (actor == null || actor.owner != owner || actor.cacheOwner != cacheOwner || actor.cookie != cookie) {
                    if (actor != null) revision++
                    current.value = PhrasebookActor(owner, cacheOwner, cookie)
                }
                true
            }
        }

    internal class Change(val previous: PhrasebookActor?)

    suspend fun beginChange(): Change? = startChange(null, null)

    suspend fun beginVerifiedChange(actor: PhrasebookActor, readCookie: () -> String): Change? =
        startChange(actor, readCookie)

    private suspend fun startChange(actor: PhrasebookActor?, readCookie: (() -> String)?): Change? =
        cacheBarrier.withLock {
            synchronized(this) {
                if (transition != null || (actor != null && (current.value !== actor || readCookie?.invoke() != actor.cookie))) {
                    return@synchronized null
                }
                revision++
                Change(current.value).also {
                    transition = it
                    current.value = null
                }
            }
        }

    @Synchronized fun finish(change: Change, restoreCookie: String? = null) {
        check(transition === change)
        val previous = change.previous
        current.value = previous?.takeIf { restoreCookie == it.cookie }
            ?.let { PhrasebookActor(it.owner, it.cacheOwner, it.cookie) }
        transition = null
        revision++
    }
}

internal fun SessionData.notesOwner(cookie: String): String? {
    if (!authenticated) return null
    val identity = account?.login?.takeIf { it.isNotBlank() }?.let { "login:" + it }
        ?: user?.telegramAccount?.id?.let { "telegram:" + it }
        ?: return null
    // Include the creation identity when the server supplies it, to isolate reused login names.
    val stamp = user?.createdAt?.takeIf { it.isNotBlank() }?.let { "created:" + it }
        ?: cookie.takeIf { it.isNotEmpty() }?.let { "session:" + phrasebookProfile(it) }
        ?: return null
    return identity + "|" + stamp
}
