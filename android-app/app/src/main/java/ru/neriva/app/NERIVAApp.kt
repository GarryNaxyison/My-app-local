package ru.neriva.app

import android.app.Application
import android.net.ConnectivityManager
import android.net.Network
import kotlinx.coroutines.CancellationException
import ru.neriva.app.data.repo.StudyStore
import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import okhttp3.OkHttpClient
import okhttp3.HttpUrl.Companion.toHttpUrl
import ru.neriva.app.data.api.NerivaApi
import ru.neriva.app.data.api.sendStudyEvent
import ru.neriva.app.data.api.NerivaApiClient
import ru.neriva.app.data.api.PersistentCookieJar
import ru.neriva.app.data.api.LessonTextRetryApi
import ru.neriva.app.data.db.NerivaDatabase
import ru.neriva.app.data.repo.AuthRepository
import ru.neriva.app.data.repo.NerivaPhrasebookRemoteDataSource
import ru.neriva.app.data.repo.PhrasebookRepository
import ru.neriva.app.data.repo.PhrasebookAccounts
import ru.neriva.app.data.repo.SessionRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import ru.neriva.app.audio.isVoiceCacheFile

class NERIVAApp : Application() {

    internal lateinit var study: StudyStore
        private set

    internal fun syncStudyEvents() {
        val owner = study.owner ?: return
        appScope.launch {
            try {
                study.syncStudyEvents(owner) { apiClient.sendStudyEvent(it) }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // Retry the same event IDs in order on reconnect.
            }
        }
    }

    internal fun syncStudy() {
        syncStudyEvents()
        val owner = study.owner ?: return
        appScope.launch {
            try {
                study.sync(owner) { apiClient.syncStudy(it).accepted }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // Keep the original IDs until the server confirms the entire batch.
            }
        }
    }

    lateinit var apiClient: NerivaApi
    lateinit var authRepo: AuthRepository
    lateinit var sessionRepo: SessionRepository
    internal lateinit var lessonTextRetryApi: LessonTextRetryApi
        private set
    internal lateinit var phrasebookRepo: PhrasebookRepository
    internal val phrasebookAccounts = PhrasebookAccounts()

    internal fun phrasebookCookie() = cookieJar.cookieHeader(NOTES_URL)

    internal fun clearMatchingSession(expected: String): Boolean {
        val cleared = cookieJar.clearMatching(NOTES_URL, expected)
        if (cleared) authRepo.clearLocalSession()
        return cleared
    }
    lateinit var database: NerivaDatabase
    lateinit var encryptedPrefs: EncryptedSharedPreferences
    lateinit var cookieJar: PersistentCookieJar

    /**
     * Shared OkHttp client that reuses [cookieJar], so TTS/voice/image requests
     * stay authenticated with the same session cookie as the Retrofit API.
     */
    lateinit var sharedHttpClient: OkHttpClient
        private set

    val appScope = CoroutineScope(Dispatchers.IO)

    override fun onCreate() {
        super.onCreate()
        instance = this
        val startedAt = System.currentTimeMillis()
        appScope.launch {
            cacheDir.listFiles().orEmpty().filter {
                isVoiceCacheFile(it.name) && it.isFile && it.lastModified() < startedAt
            }.forEach { it.delete() }
        }

        val masterKey = MasterKey.Builder(this)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()

        encryptedPrefs = EncryptedSharedPreferences.create(
            this,
            "neriva_secure_prefs",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        ) as EncryptedSharedPreferences

        database = NerivaDatabase.getInstance(this)

        cookieJar = PersistentCookieJar(encryptedPrefs)
        sharedHttpClient = NerivaApiClient.buildClient(cookieJar)
        apiClient = NerivaApiClient.create(
            baseUrl = API_BASE_URL,
            cookieJar = cookieJar
        )

        study = StudyStore(
            { encryptedPrefs.getString(it, null) },
            { key, value ->
                val editor = encryptedPrefs.edit()
                if (value == null) editor.remove(key) else editor.putString(key, value)
                editor.apply()
            },
        )
        getSystemService(ConnectivityManager::class.java)?.registerDefaultNetworkCallback(
            object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) = syncStudy()
            },
        )
        val scopedAccount = NerivaApiClient.createPhrasebook(API_BASE_URL, sharedHttpClient)
        lessonTextRetryApi = NerivaApiClient.createLessonTextRetry(API_BASE_URL, sharedHttpClient)
        authRepo = AuthRepository(apiClient, encryptedPrefs, scopedAccount)
        sessionRepo = SessionRepository(apiClient)
        phrasebookRepo = PhrasebookRepository(
            NerivaPhrasebookRemoteDataSource(scopedAccount),
            database.phrasebookDao(),
            phrasebookAccounts.active,
            phrasebookAccounts.cacheBarrier,
        )
    }

    companion object {
        private const val API_BASE_URL = "https://api.neriva.ru/"
        private val NOTES_URL = (API_BASE_URL + "api/phrasebook").toHttpUrl()
        lateinit var instance: NERIVAApp
            private set

        fun context(): Context = instance.applicationContext
    }
}
