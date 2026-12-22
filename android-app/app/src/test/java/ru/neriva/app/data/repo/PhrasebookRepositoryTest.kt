package ru.neriva.app.data.repo

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test
import ru.neriva.app.data.api.OkResponse
import ru.neriva.app.data.api.PhraseSuggestion
import ru.neriva.app.data.api.PhraseSaveRequest
import ru.neriva.app.data.api.PhrasebookResponse
import ru.neriva.app.data.db.PhrasebookDao
import ru.neriva.app.data.db.PhrasebookEntity
import ru.neriva.app.data.model.PhrasebookItem
import ru.neriva.app.data.model.AccountInfo
import ru.neriva.app.data.model.SessionData
import ru.neriva.app.data.model.TelegramAccount
import ru.neriva.app.data.model.UserProfile

class PhrasebookRepositoryTest {
    @Test fun activeObserverFollowsLoginLogoutAndAccountChanges() = runBlocking {
        val owner = FakePhrasebookAccounts("first")
        val remote = FakePhrasebookRemote(listOf(PhrasebookItem(id = "a", phrase = "Private")))
        val repo = PhrasebookRepository(remote, FakePhrasebookDao(), owner.actors)
        repo.refresh()
        val seen = Channel<List<String>>(Channel.UNLIMITED)
        val job = launch { repo.observeAll().collect { rows -> seen.send(rows.map { it.phrase }) } }
        try {
            withTimeout(5000) {
                assertEquals(listOf("Private"), seen.receive())
                owner.value = null
                assertEquals(emptyList<String>(), seen.receive())
                owner.value = "second"
                assertEquals(emptyList<String>(), seen.receive())
                remote.items = listOf(PhrasebookItem(id = "b", phrase = "Other"))
                repo.refresh()
                assertEquals(listOf("Other"), seen.receive())
                owner.value = "first"
                assertEquals(listOf("Private"), seen.receive())
            }
        } finally {
            job.cancel()
        }
    }

    @Test fun tutorLoadsOnlyMissingNotesAndDoesNotOverwriteANewerSave() = runBlocking {
        val owner = FakePhrasebookAccounts("test")
        val dao = FakePhrasebookDao()
        val remote = FakePhrasebookRemote(listOf(PhrasebookItem(id = "old", phrase = "Old")))
        val repository = PhrasebookRepository(remote, dao, owner.actors)
        remote.beforeResponse = {
            dao.replaceAll(phrasebookProfile("test"), listOf(
                PhrasebookEntity("new", "New", null, null, null, null, null, phrasebookProfile("test"))
            ))
        }
        repository.refreshIfEmpty()
        assertEquals("New", repository.getCached().single().phrase)
        remote.beforeResponse = { error("Existing cache should be reused") }
        repository.refreshIfEmpty()
    }

    @Test fun accountSwitchNeverReusesOtherProfilesNotes() = runBlocking {
        val owner = FakePhrasebookAccounts("first")
        val remote = FakePhrasebookRemote(listOf(PhrasebookItem(id = "same", phrase = "First note")))
        val repo = PhrasebookRepository(remote, FakePhrasebookDao(), owner.actors)
        val stream = repo.observeAll()
        repo.refresh()
        assertEquals("First note", stream.first().single().phrase)
        owner.value = "second"
        assertEquals(emptyList<PhrasebookEntity>(), stream.first())
        remote.items = listOf(PhrasebookItem(id = "same", phrase = "Second note"))
        repo.refresh()
        assertEquals("Second note", repo.getCached().single().phrase)
        owner.value = null
        assertEquals(emptyList<PhrasebookEntity>(), stream.first())
        check(runCatching { repo.save("No session") }.isFailure)
        assertEquals(null, remote.savedRequest)
        owner.value = "first"
        assertEquals("First note", repo.getCached().single().phrase)
        owner.value = null
        repo.clearProfile("first")
        owner.value = "first"
        check(repo.getCached().isEmpty())
        owner.value = "second"
        assertEquals("Second note", stream.first().single().phrase)
    }

    @Test fun lateServerResultsDoNotReplaceAnotherProfilesCache() = runBlocking {
        val owner = FakePhrasebookAccounts("second")
        val remote = FakePhrasebookRemote(listOf(PhrasebookItem(id = "b", phrase = "Keep")))
        val repo = PhrasebookRepository(remote, FakePhrasebookDao(), owner.actors)
        repo.refresh()
        owner.value = "first"
        remote.items = listOf(PhrasebookItem(id = "a", phrase = "Late"))
        remote.beforeResponse = { owner.value = "second" }
        check(runCatching { repo.refresh() }.isFailure)
        assertEquals("Keep", repo.getCached().single().phrase)
        owner.value = "first"
        check(runCatching { repo.saveSuggestion("Late", "practice") }.isFailure)
        assertEquals("Keep", repo.getCached().single().phrase)
        owner.value = "first"
        check(repo.getCached().isEmpty())
    }

    @Test fun staleResultsAndQueuedWritesCannotSurviveLogoutAndSameAccountLogin() = runBlocking {
        val owner = FakePhrasebookAccounts("first")
        val dao = FakePhrasebookDao()
        val remote = FakePhrasebookRemote(listOf(PhrasebookItem(id = "late", phrase = "Old private result")))
        val repo = PhrasebookRepository(remote, dao, owner.actors)
        val original = checkNotNull(owner.actors.value)
        val entered = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        remote.beforeResponse = { entered.complete(Unit); release.await() }
        withTimeout(5000) {
            val read = async { runCatching { repo.refresh(original) } }
            entered.await()
            val write = async { runCatching { repo.save("do not send", actor = original) } }
            owner.value = null
            repo.clearProfile("first")
            owner.value = "second"
            owner.value = "first"
            release.complete(Unit)
            check(read.await().isFailure)
            check(write.await().isFailure)
            assertEquals(original, remote.lastActor)
            assertEquals(null, remote.savedRequest)
            assertEquals(emptyList<PhrasebookEntity>(), repo.getCached())
        }
    }

    @Test fun staleSessionChecksCannotRestoreAnActorDuringOrAfterAccountChange() = runBlocking {
        val accounts = PhrasebookAccounts()
        val before = checkNotNull(accounts.checkToken())
        check(accounts.activate(before, "first", "first", "mock-a"))
        val original = accounts.active.value
        val transition = checkNotNull(accounts.beginChange())
        assertEquals(null, accounts.checkToken())
        check(!accounts.activate(before, "first", "first", "mock-a"))
        assertEquals(null, accounts.active.value)
        accounts.finish(transition)
        check(!accounts.activate(before, "first", "first", "mock-a"))
        check(accounts.activate(checkNotNull(accounts.checkToken()), "first", "first", "mock-a"))
        check(original !== accounts.active.value)
    }

    @Test fun staleSettingsActorCannotActOnAnotherLogin() = runBlocking {
        val accounts = PhrasebookAccounts()
        check(accounts.activate(checkNotNull(accounts.checkToken()), "a", "login:a", "fake-a"))
        val a = checkNotNull(accounts.active.value)
        val logout = checkNotNull(accounts.beginVerifiedChange(a) { "fake-a" })
        assertEquals(null, accounts.active.value)
        accounts.finish(logout)
        check(accounts.activate(checkNotNull(accounts.checkToken()), "b", "login:b", "fake-b"))
        val b = checkNotNull(accounts.active.value)
        assertEquals(null, accounts.beginVerifiedChange(a) { "fake-b" })
        assertEquals(null, accounts.beginVerifiedChange(b) { "fake-a" })
        assertEquals(b, accounts.active.value)
    }

    @Test fun externalCookieRotationInvalidatesTheVisibleNotesActorAndPendingChecks() = runBlocking {
        val accounts = PhrasebookAccounts()
        val token = checkNotNull(accounts.checkToken())
        accounts.activate(token, "owner", "login:owner|created:original", "old")
        val actor = checkNotNull(accounts.active.value)
        assertNull(accounts.invalidateChangedCookie { "old" })
        assertSame(actor, accounts.invalidateChangedCookie { "new" })
        assertNull(accounts.active.value)
        assertFalse(accounts.canApply(token))
        assertFalse(accounts.activate(token, "owner", actor.cacheOwner, "old"))
    }

    @Test fun cacheIdentitySeparatesNumericLoginsAndReusedProfileNames() {
        val web = SessionData(authenticated = true, account = AccountInfo(login = "42"),
            user = UserProfile(createdAt = "initial"))
        val telegram = SessionData(authenticated = true,
            user = UserProfile(telegramAccount = TelegramAccount(id = 42), createdAt = "initial"))
        fun cookie(uid: Long, nonceShape: Char = 'A') = "poliglot_web_session=$uid." + nonceShape.toString().repeat(43)
        val webKey = checkNotNull(web.notesOwner(cookie(-123)))
        val telegramKey = checkNotNull(telegram.notesOwner(cookie(42)))
        check(webKey != telegramKey)
        check(webKey != web.copy(user = UserProfile(createdAt = "later")).notesOwner(cookie(-123)))
        // Replacing the same username in the same UTC second issues a new verified UID.
        check(webKey != web.notesOwner(cookie(-124)))
        // Telegram can reuse its platform ID: a fresh session proof partitions that incarnation.
        check(telegramKey != telegram.notesOwner(cookie(42, 'B')))
        assertEquals(webKey, web.notesOwner("other=unchanged; " + cookie(-123, 'C')))
        assertNull(telegram.notesOwner(cookie(-123)))
        assertNull(web.notesOwner("unknown=value"))
        assertNull(web.notesOwner(cookie(-123) + "; " + cookie(-124)))
        assertNull(web.copy(authenticated = false).notesOwner(cookie(-123)))
    }

    @Test fun sessionChangeWaitsForAnAlreadyStartedRoomCommit() = runBlocking {
        val accounts = PhrasebookAccounts()
        check(accounts.activate(checkNotNull(accounts.checkToken()), "a", "login:a", "fake-a"))
        val a = checkNotNull(accounts.active.value)
        val dao = FakePhrasebookDao()
        val repo = PhrasebookRepository(FakePhrasebookRemote(listOf(PhrasebookItem(id = "note", phrase = "Cached"))),
            dao, accounts.active, accounts.cacheBarrier)
        val entered = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        dao.beforeReplace = { entered.complete(Unit); release.await() }
        withTimeout(5000) {
            val write = async { repo.refresh(a) }
            entered.await()
            val change = async(start = CoroutineStart.UNDISPATCHED) { accounts.beginVerifiedChange(a) { "fake-a" } }
            check(!change.isCompleted)
            release.complete(Unit)
            write.await()
            accounts.finish(checkNotNull(change.await()))
            assertEquals(emptyList<PhrasebookEntity>(), repo.getCached())
        }
    }

    @Test fun pinnedNotesObserverNeverShowsRowsFromANewActor() = runBlocking {
        val owner = FakePhrasebookAccounts("a")
        val remote = FakePhrasebookRemote(listOf(PhrasebookItem(id = "a", phrase = "First")))
        val repo = PhrasebookRepository(remote, FakePhrasebookDao(), owner.actors)
        val a = checkNotNull(owner.actors.value)
        repo.refresh(a)
        val firstForm = repo.observeAll(a)
        assertEquals("First", firstForm.first().single().phrase)
        owner.value = "b"
        remote.items = listOf(PhrasebookItem(id = "b", phrase = "Second"))
        repo.refresh()
        assertEquals(emptyList<PhrasebookEntity>(), firstForm.first())
        assertEquals("Second", repo.observeAll().first().single().phrase)
    }

    @Test fun suggestionRequiresConfirmationBeforeChangingTheCache() = runBlocking {
        val dao = FakePhrasebookDao()
        val remote = FakePhrasebookRemote(listOf(PhrasebookItem(id = "old", phrase = "Hi", note = "Personal")))
        val repo = PhrasebookRepository(remote, dao, FakePhrasebookAccounts("test").actors)
        repo.saveSuggestion(" HI ", "practice")
        remote.items = emptyList()
        check(runCatching { repo.saveSuggestion("Other", "lesson") }.isFailure)
        assertEquals("Personal", dao.getAll(phrasebookProfile("test")).single().note)
    }

    @Test
    fun refreshReplacesCachedItemsWithServerItems() = runBlocking {
        val dao = FakePhrasebookDao(
            PhrasebookEntity("stale", "Stale", null, null, null, null, null, phrasebookProfile("test"))
        )
        val remote = FakePhrasebookRemote(
            items = listOf(PhrasebookItem(id = "server-1", phrase = "Where is the station?", translation = "Где станция?"))
        )
        val repository = PhrasebookRepository(remote, dao, FakePhrasebookAccounts("test").actors)

        repository.refresh()

        assertEquals(listOf("server-1"), dao.getAll(phrasebookProfile("test")).map { it.id })
        assertEquals("Где станция?", dao.getAll(phrasebookProfile("test")).single().translation)
    }

    @Test
    fun savePostsPhraseThenRefreshesCachedItems() = runBlocking {
        val dao = FakePhrasebookDao()
        val remote = FakePhrasebookRemote(
            items = listOf(PhrasebookItem(id = "server-2", phrase = "Thank you", source = "manual"))
        )
        val repository = PhrasebookRepository(remote, dao, FakePhrasebookAccounts("test").actors)

        repository.save(phrase = "Thank you", translation = "Спасибо", note = "Polite", source = "manual", language = "en")

        assertEquals(
            PhraseSaveRequest("Thank you", "Спасибо", "Polite", "manual", "en"),
            remote.savedRequest
        )
        assertEquals(listOf("server-2"), dao.getAll(phrasebookProfile("test")).map { it.id })
    }

    @Test
    fun deleteSendsServerIdThenRefreshesCachedItems() = runBlocking {
        val dao = FakePhrasebookDao(PhrasebookEntity("old", "Old", null, null, null, null, null, phrasebookProfile("test")))
        val remote = FakePhrasebookRemote(items = emptyList())
        val repository = PhrasebookRepository(remote, dao, FakePhrasebookAccounts("test").actors)

        repository.delete("old")

        assertEquals("old", remote.deletedId)
        assertEquals(emptyList<PhrasebookEntity>(), dao.getAll(phrasebookProfile("test")))
    }
}

private class FakePhrasebookAccounts(initial: String?) {
    val actors = MutableStateFlow(initial?.let { PhrasebookActor(it, it, "mock-" + it) })
    var value: String? = initial
        set(value) {
            if (field != value) actors.value = value?.let { PhrasebookActor(it, it, "mock-" + it) }
            field = value
        }
}

private class FakePhrasebookRemote(
    var items: List<PhrasebookItem>,
) : PhrasebookRemoteDataSource {
    var savedRequest: PhraseSaveRequest? = null
    var deletedId: String? = null

    var beforeResponse: suspend () -> Unit = {}
    override suspend fun saveSuggestion(actor: PhrasebookActor, request: PhraseSuggestion) = getPhrasebook(actor)

    var lastActor: PhrasebookActor? = null
    override suspend fun getPhrasebook(actor: PhrasebookActor): PhrasebookResponse {
        lastActor = actor
        beforeResponse()
        return PhrasebookResponse(items)
    }

    override suspend fun savePhrase(actor: PhrasebookActor, request: PhraseSaveRequest): OkResponse {
        lastActor = actor
        savedRequest = request
        return OkResponse()
    }

    override suspend fun deletePhrase(actor: PhrasebookActor, id: String): OkResponse {
        lastActor = actor
        deletedId = id
        return OkResponse()
    }
}

private class FakePhrasebookDao(
    vararg initial: PhrasebookEntity,
) : PhrasebookDao {
    private val stored = initial.toMutableList()
    private val changes = MutableStateFlow(stored.toList())
    var beforeReplace: suspend () -> Unit = {}

    override suspend fun replaceAll(profile: String, items: List<PhrasebookEntity>) {
        beforeReplace()
        super<PhrasebookDao>.replaceAll(profile, items)
    }

    override fun observeAll(profile: String): Flow<List<PhrasebookEntity>> =
        changes.map { rows -> rows.filter { it.profile == profile } }

    override suspend fun getAll(profile: String) = stored.filter { it.profile == profile }

    override suspend fun insertAll(items: List<PhrasebookEntity>) {
        stored += items
        changes.value = stored.toList()
    }

    override suspend fun clear(profile: String) {
        stored.removeAll { it.profile == profile }
        changes.value = stored.toList()
    }
}
