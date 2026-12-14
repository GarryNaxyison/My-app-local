package ru.neriva.app.data.repo

import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import ru.neriva.app.data.api.*
import ru.neriva.app.data.db.PhrasebookDao
import ru.neriva.app.data.db.PhrasebookEntity
import ru.neriva.app.data.model.*
import android.content.SharedPreferences

class AuthRepository(
    private val api: NerivaApi,
    private val prefs: SharedPreferences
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

    suspend fun logout() {
        try { api.logout() } catch (_: Exception) {}
        prefs.edit().remove(WeeklyExample.KEY).putBoolean("logged_in", false).apply()
    }

    suspend fun deleteAccount(currentPassword: String) {
        check(api.deleteAccount(DeleteAccountRequest(currentPassword)).ok)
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
    suspend fun answerLesson(recording: java.io.File) = api.lessonVoice(
        okhttp3.MultipartBody.Part.createFormData(
            "voice", "lesson.wav", recording.asRequestBody("audio/wav".toMediaTypeOrNull()),
        ),
    )
    suspend fun answerLesson(answer: String) = api.lessonAnswer(LessonAnswerRequest(answer))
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

interface PhrasebookRemoteDataSource {
    suspend fun getPhrasebook(): PhrasebookResponse
    suspend fun saveSuggestion(request: PhraseSuggestion): PhrasebookResponse
    suspend fun savePhrase(request: PhraseSaveRequest): OkResponse
    suspend fun deletePhrase(id: String): OkResponse
}

class NerivaPhrasebookRemoteDataSource(private val api: NerivaApi) : PhrasebookRemoteDataSource {
    override suspend fun getPhrasebook(): PhrasebookResponse = api.getPhrasebook()
    override suspend fun saveSuggestion(request: PhraseSuggestion) = api.saveSuggestion(request)
    override suspend fun savePhrase(request: PhraseSaveRequest): OkResponse = api.savePhrase(request)
    override suspend fun deletePhrase(id: String): OkResponse = api.deletePhrase(id)
}

class PhrasebookRepository(
    private val remote: PhrasebookRemoteDataSource,
    private val dao: PhrasebookDao,
) {
    suspend fun saveSuggestion(phrase: String, source: String) {
        val request = PhraseSuggestion(phrase.trim(), source)
        require(request.phrase.isNotEmpty() && source in setOf("lesson", "practice"))
        val items = remote.saveSuggestion(request).items.orEmpty()
        check(items.any { it.id.isNotBlank() && it.phrase.equals(request.phrase, ignoreCase = true) })
        dao.replaceAll(items.map { it.toEntity() })
    }

    suspend fun getCached(): List<PhrasebookEntity> = dao.getAll()

    suspend fun refresh() {
        val cachedItems = remote.getPhrasebook().items.orEmpty().map { it.toEntity() }
        dao.replaceAll(cachedItems)
    }

    suspend fun save(
        phrase: String,
        translation: String? = null,
        note: String? = null,
        source: String? = null,
        language: String? = null,
    ) {
        remote.savePhrase(PhraseSaveRequest(phrase, translation, note, source, language))
        refresh()
    }

    suspend fun delete(id: String) {
        remote.deletePhrase(id)
        refresh()
    }

    fun observeAll() = dao.observeAll()

    private fun PhrasebookItem.toEntity() = PhrasebookEntity(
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
