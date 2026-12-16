package ru.neriva.app.data.repo

import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import ru.neriva.app.data.api.*
import ru.neriva.app.data.db.PhrasebookDao
import ru.neriva.app.data.db.PhrasebookEntity
import ru.neriva.app.data.model.*
import android.content.SharedPreferences
import java.security.MessageDigest
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.buffer
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

class AuthRepository internal constructor(
    private val api: NerivaApi,
    private val prefs: SharedPreferences,
    private val scoped: PhrasebookApi
) {
    suspend fun login(login: String, password: String, captchaToken: String? = null): SessionData {
        val resp = api.login(LoginRequest(login = login, password = password, captchaToken = captchaToken))
        prefs.edit().putBoolean("logged_in", true).apply()
        return resp
    }

    suspend fun register(login: String, password: String, passwordConfirm: String, referralCode: String? = null, captchaToken: String? = null): SessionData {
        val resp = api.register(
            RegisterRequest(
                login = login, password = password,
                passwordConfirm = passwordConfirm, referralCode = referralCode,
                captchaToken = captchaToken
            )
        )
        prefs.edit().putBoolean("logged_in", true).apply()
        return resp
    }

    internal suspend fun logout(actor: PhrasebookActor) {
        try {
            scoped.logout(actor.cookie)
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // The UI still closes the matching local session if the server is unreachable.
        }
    }

    internal suspend fun deleteAccount(actor: PhrasebookActor, currentPassword: String) {
        check(scoped.deleteAccount(actor.cookie, DeleteAccountRequest(currentPassword)).ok)
    }

    internal fun clearLocalSession() {
        prefs.edit().remove(WeeklyExample.KEY).putBoolean("logged_in", false).apply()
    }

    suspend fun changePassword(oldPassword: String?, newPassword: String, confirmPassword: String) {
        api.changePassword(PasswordRequest(oldPassword, newPassword, confirmPassword))
    }

    val isLoggedIn: Boolean get() = prefs.getBoolean("logged_in", false)
}

class SessionRepository(private val api: NerivaApi) {
    suspend fun getSession(): SessionData = api.getSession()

    suspend fun updateSettings(
        interfaceLanguage: String? = null,
        learningLanguage: String? = null,
        level: String? = null,
        learningFocus: String? = null
    ): SessionData = api.updateSettings(
        SettingsRequest(
            interfaceLanguage = interfaceLanguage,
            learningLanguage = learningLanguage,
            level = level,
            learningFocus = learningFocus
        )
    )

    suspend fun claimDailyBonus() = api.claimDailyBonus()

    suspend fun getProgress() = api.getProgress().user
    suspend fun getTransferProgress() = api.getTransferProgress()

    suspend fun getLeaderboard(language: String? = null) = api.getLeaderboard(language)

    suspend fun getPremiumPlans() = api.getPremiumPlans()

    suspend fun createPayment(tier: String, period: String, method: String) =
        api.createPayment(PaymentRequest(tier, period, method))

    suspend fun activateKey(key: String) = api.activateKey(ActivationKeyRequest(key))
}

class TutorRepository(private val api: NerivaApi) {
    suspend fun openLesson(sessionId: String?, reviewLessonId: String?) = when {
        !sessionId.isNullOrBlank() -> api.aiTutorSession(sessionId)
        !reviewLessonId.isNullOrBlank() -> restart(reviewLessonId)
        else -> api.aiTutorStart()
    }
    suspend fun restart(lessonId: String) = api.aiTutorRestart(mapOf("lesson_id" to lessonId))
    suspend fun answer(input: String, sessionId: String?, stage: String, isChoice: Boolean) =
        api.aiTutorAnswer(TutorAnswerRequest(sessionId, stage, if (isChoice) "" else input, if (isChoice) input else "", input))
    suspend fun finish() = api.aiTutorFinish()
    suspend fun completed(page: Int = 1) = api.aiTutorCompleted(page)
}

class VocabularyRepository(private val api: NerivaApi) {
    suspend fun getList(page: Int = 1, pageSize: Int = 20) = api.vocabulary(page, pageSize)
    suspend fun nextWord() = api.wordsNext()
    suspend fun answerWord(answerId: String) = api.wordsAnswer(WordChoiceRequest(answerId))
    suspend fun reportWord(wordId: String, action: String = "wrong") = api.wordsReport(WordReportRequest(wordId, action))
    suspend fun nextGame() = api.wordGameNext()
    suspend fun answerGame(answer: String, sessionId: String? = null, wordId: String? = null) =
        api.wordGameAnswer(AnswerRequest(answer, sessionId, wordId))
    suspend fun startSpelling() = api.spellingStart()
    suspend fun answerSpelling(answer: String, sessionId: String? = null, wordId: String? = null) =
        api.spellingAnswer(AnswerRequest(answer, sessionId, wordId))
}

class PracticeRepository(private val api: NerivaApi) {
    suspend fun preparePassage(text: String) = api.preparePassage(PassageRequest(text.trim()))

    suspend fun send(message: String? = null, sessionId: String? = null, action: String? = null) =
        api.practice(PracticeRequest(message, sessionId, action))

    /** Upload a recorded voice message (WAV/AAC) and receive the AI reply. */
    suspend fun sendVoice(audioFile: java.io.File, message: String? = null, sessionId: String? = null): PracticeMessage {
        val reqFile = audioFile.asRequestBody("audio/wav".toMediaTypeOrNull())
        val voicePart = okhttp3.MultipartBody.Part.createFormData(
            "voice", "recording.wav", reqFile
        )
        val messagePart = message?.takeIf { it.isNotBlank() }
            ?.toRequestBody("text/plain".toMediaTypeOrNull())
        val sessionPart = sessionId?.takeIf { it.isNotBlank() }
            ?.toRequestBody("text/plain".toMediaTypeOrNull())
        return api.practiceVoice(voicePart, messagePart, sessionPart)
    }

    suspend fun startSpeech(previous: String, shadowing: Boolean): SpeechAttempt {
        val body = mapOf("previous" to previous)
        return if (shadowing) api.shadowingStart(body) else api.pronunciationStart(body)
    }

    suspend fun checkSpeech(file: java.io.File, target: String, shadowing: Boolean): SpeechAttempt {
        require(target.isNotBlank())
        val voice = okhttp3.MultipartBody.Part.createFormData("voice", file.name, file.asRequestBody("audio/wav".toMediaTypeOrNull()))
        val phrase = target.trim().toRequestBody("text/plain; charset=utf-8".toMediaTypeOrNull())
        return if (shadowing) api.shadowingAnswerVoice(voice, phrase) else api.pronunciationCheckVoice(voice, phrase)
    }

    suspend fun startLesson() = api.lessonStart()
    suspend fun answerLesson(recording: java.io.File, attemptId: String? = null) = api.lessonVoice(
        okhttp3.MultipartBody.Part.createFormData(
            "voice", "lesson.wav", recording.asRequestBody("audio/wav".toMediaTypeOrNull()),
        ),
        attemptId,
    )
    suspend fun answerLesson(answer: String, attemptId: String? = null) =
        api.lessonAnswer(LessonAnswerRequest(answer), attemptId)
}

class MistakesRepository(private val api: NerivaApi) {
    suspend fun getAll() = api.getMistakes()
    suspend fun finishTransfer(reviewId: String) = api.finishMistakeTransfer(mapOf("review_id" to reviewId))
    suspend fun startPractice(reviewId: String? = null) =
        api.mistakePracticeStart(if (reviewId == null) emptyMap() else mapOf("review_id" to reviewId))
    suspend fun answerPractice(answer: String, reviewId: String? = null) =
        api.mistakePracticeAnswer(MistakeAnswer(answer, reviewId))
    suspend fun delete(index: Int) = api.deleteMistake(MistakeDeleteRequest(index))
    suspend fun clearAll() = api.clearMistakes()
}

internal interface PhrasebookRemoteDataSource {
    suspend fun getPhrasebook(actor: PhrasebookActor): PhrasebookResponse
    suspend fun saveSuggestion(actor: PhrasebookActor, request: PhraseSuggestion): PhrasebookResponse
    suspend fun savePhrase(actor: PhrasebookActor, request: PhraseSaveRequest): OkResponse
    suspend fun deletePhrase(actor: PhrasebookActor, id: String): OkResponse
}

internal class NerivaPhrasebookRemoteDataSource(private val api: PhrasebookApi) : PhrasebookRemoteDataSource {
    override suspend fun getPhrasebook(actor: PhrasebookActor) = api.getPhrasebook(actor.cookie)
    override suspend fun saveSuggestion(actor: PhrasebookActor, request: PhraseSuggestion) = api.saveSuggestion(actor.cookie, request)
    override suspend fun savePhrase(actor: PhrasebookActor, request: PhraseSaveRequest) = api.savePhrase(actor.cookie, request)
    override suspend fun deletePhrase(actor: PhrasebookActor, id: String) = api.deletePhrase(actor.cookie, id)
}

internal fun phrasebookProfile(owner: String): String =
    MessageDigest.getInstance("SHA-256").digest(owner.toByteArray())
        .joinToString("") { (it.toInt() and 255).toString(16).padStart(2, '0') }

internal class PhrasebookRepository(
    private val remote: PhrasebookRemoteDataSource,
    private val dao: PhrasebookDao,
    private val actors: StateFlow<PhrasebookActor?>,
    private val writes: Mutex = Mutex(),
) {
    private fun current() = checkNotNull(actors.value)
    private fun checkActor(actor: PhrasebookActor) = check(actors.value === actor)

    suspend fun clearProfile(cacheOwner: String) = writes.withLock {
        dao.clear(phrasebookProfile(cacheOwner))
    }

    private suspend fun cache(
        actor: PhrasebookActor, items: List<PhrasebookItem>, onlyIfEmpty: Boolean = false,
    ) = writes.withLock {
        checkActor(actor)
        val profile = phrasebookProfile(actor.cacheOwner)
        if (onlyIfEmpty && dao.getAll(profile).isNotEmpty()) return@withLock
        checkActor(actor)
        dao.replaceAll(profile, items.map { it.toEntity(profile) })
        checkActor(actor)
    }

    suspend fun saveSuggestion(phrase: String, source: String, actor: PhrasebookActor = current()) =
        actor.requests.withLock {
            checkActor(actor)
            val request = PhraseSuggestion(phrase.trim(), source)
            require(request.phrase.isNotEmpty() && source in setOf("lesson", "practice"))
            val items = remote.saveSuggestion(actor, request).items.orEmpty()
            check(items.any { it.id.isNotBlank() && it.phrase.equals(request.phrase, ignoreCase = true) })
            cache(actor, items)
        }

    suspend fun getCached(): List<PhrasebookEntity> {
        val actor = actors.value ?: return emptyList()
        return dao.getAll(phrasebookProfile(actor.cacheOwner)).takeIf { actors.value === actor }.orEmpty()
    }

    suspend fun refreshIfEmpty(actor: PhrasebookActor = current()) = actor.requests.withLock {
        checkActor(actor)
        if (dao.getAll(phrasebookProfile(actor.cacheOwner)).isEmpty()) {
            checkActor(actor)
            cache(actor, remote.getPhrasebook(actor).items.orEmpty(), onlyIfEmpty = true)
        }
    }

    suspend fun loadForStudy(actor: PhrasebookActor): List<PhrasebookItem> = actor.requests.withLock {
        checkActor(actor)
        val items = remote.getPhrasebook(actor).items.orEmpty()
        checkActor(actor)
        items
    }

    suspend fun refresh(actor: PhrasebookActor = current()) = actor.requests.withLock {
        reloadLocked(actor)
    }

    private suspend fun reloadLocked(actor: PhrasebookActor) {
        checkActor(actor)
        cache(actor, remote.getPhrasebook(actor).items.orEmpty())
    }

    suspend fun save(
        phrase: String,
        translation: String? = null,
        note: String? = null,
        source: String? = null,
        language: String? = null,
        actor: PhrasebookActor = current(),
    ) = actor.requests.withLock {
        checkActor(actor)
        check(remote.savePhrase(actor, PhraseSaveRequest(phrase, translation, note, source, language)).ok)
        reloadLocked(actor)
    }

    suspend fun delete(id: String, actor: PhrasebookActor = current()) = actor.requests.withLock {
        checkActor(actor)
        check(remote.deletePhrase(actor, id).ok)
        reloadLocked(actor)
    }

    @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
    fun observeAll() = observe(followActive = true, expected = null)

    fun observeAll(actor: PhrasebookActor?) = observe(followActive = false, expected = actor)

    @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
    private fun observe(followActive: Boolean, expected: PhrasebookActor?) = actors.flatMapLatest { actor ->
        if (actor == null || (!followActive && actor !== expected)) flowOf(emptyList()) else
            dao.observeAll(phrasebookProfile(actor.cacheOwner)).map { rows ->
                if (actors.value === actor) rows else emptyList()
            }
    }.buffer(0)

    private fun PhrasebookItem.toEntity(profile: String) = PhrasebookEntity(
        profile = profile,
        id = id,
        phrase = phrase,
        translation = translation,
        note = note,
        source = source,
        language = language,
        createdAt = createdAt,
    )
}

class ToolsRepository(private val api: NerivaApi) {
    suspend fun translate(text: String, sourceLanguage: String? = null, targetLanguage: String? = null) =
        api.translate(TranslateRequest(text, sourceLanguage, targetLanguage))

    suspend fun voiceToTextFile(audioFile: java.io.File): VoiceTextResponse {
        val reqFile = audioFile.asRequestBody("audio/wav".toMediaTypeOrNull())
        return api.voiceToTextMultipart(okhttp3.MultipartBody.Part.createFormData("voice", "recording.wav", reqFile))
    }

    /** Translate text from an uploaded image (tools photo-translation mode). */
    suspend fun imageTranslate(imageFile: java.io.File, targetLanguage: String): TranslatorResult {
        val reqFile = imageFile.asRequestBody("image/*".toMediaTypeOrNull())
        val imagePart = okhttp3.MultipartBody.Part.createFormData("image", imageFile.name, reqFile)
        val langPart = targetLanguage.toRequestBody("text/plain".toMediaTypeOrNull())
        return api.imageTranslate(imagePart, langPart)
    }
}
