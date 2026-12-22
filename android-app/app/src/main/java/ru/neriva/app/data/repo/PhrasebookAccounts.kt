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

    suspend fun activate(
        token: Long, owner: String?, cacheOwner: String?, cookie: String, stillValid: () -> Boolean = { true },
    ): Boolean = cacheBarrier.withLock {
            synchronized(this) {
                if (!canApply(token) || !stillValid()) return@synchronized false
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

    suspend fun invalidateChangedCookie(readCookie: () -> String): PhrasebookActor? =
        cacheBarrier.withLock {
            synchronized(this) {
                val actor = current.value
                if (transition != null || actor == null || readCookie() == actor.cookie) return@synchronized null
                revision++
                current.value = null
                actor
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

private val stableSessionShape = Regex("""(-?[1-9][0-9]{0,18})[.]([A-Za-z0-9_-]{43})""")

/** Local partition only. Pass this from the authenticated result for the unchanged request cookie.
 * The server verifies the session; this parser grants no authentication or API permissions.
 */
internal fun SessionData.notesOwner(cookie: String): String? {
    if (!authenticated) return null
    val telegramId = user?.telegramAccount?.id?.takeIf { it > 0 }
    val identity = account?.login?.takeIf { it.isNotBlank() }?.let { "login:" + it }
        ?: telegramId?.let { "telegram:" + it }
        ?: return null
    val signed = cookie.split(';').asSequence().map(String::trim)
        .filter { it.substringBefore('=') == "poliglot_web_session" }
        .map { it.substringAfter('=', "") }.toList().singleOrNull() ?: return null
    val uid = stableSessionShape.matchEntire(signed)?.groupValues?.get(1)?.toLongOrNull() ?: return null
    if (telegramId != null && telegramId != uid) return null
    val stamp = user?.createdAt.orEmpty()
    // A password-only learner has a new random ID after registration. A Telegram ID can
    // be reused on re-registration; its nonce-bound signature distinguishes incarnations.
    // Neither the raw cookie nor the signature is persisted as a cache key.
    val incarnation = if (uid > 0 || stamp.isBlank()) phrasebookProfile(signed) else ""
    return "verified:" + phrasebookProfile("$identity|uid:$uid|created:$stamp|instance:$incarnation")
}
