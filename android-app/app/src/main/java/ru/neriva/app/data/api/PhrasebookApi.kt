package ru.neriva.app.data.api

import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.POST
import retrofit2.http.Query
import ru.neriva.app.data.repo.StudyBatch
import ru.neriva.app.data.repo.StudyEvent
import ru.neriva.app.data.repo.StudyEventReceipt
import ru.neriva.app.data.repo.StudyReceipt

internal suspend fun PhrasebookApi.sendStudyEvent(cookie: String, event: StudyEvent): Boolean =
    when (event.stage) {
        "lesson_started", "answer_checked" -> lessonEvent(cookie, event).stored
        else -> travelEvent(cookie, event).stored
    }

/** Private operations use the credentials captured for the verified actor. */
internal interface PhrasebookApi {
    @POST("api/auth/logout")
    suspend fun logout(@Header("Cookie") cookie: String): OkResponse

    @POST("api/auth/delete-account")
    suspend fun deleteAccount(@Header("Cookie") cookie: String, @Body body: DeleteAccountRequest): OkResponse

    @POST("api/android/lesson-events")
    suspend fun lessonEvent(@Header("Cookie") cookie: String, @Body event: StudyEvent): StudyEventReceipt

    @POST("api/android/travel-events")
    suspend fun travelEvent(@Header("Cookie") cookie: String, @Body event: StudyEvent): StudyEventReceipt

    @POST("api/offline-reviews")
    suspend fun syncStudy(@Header("Cookie") cookie: String, @Body batch: StudyBatch): StudyReceipt

    @GET("api/phrasebook")
    suspend fun getPhrasebook(@Header("Cookie") cookie: String): PhrasebookResponse

    @POST("api/phrasebook/suggestion")
    suspend fun saveSuggestion(@Header("Cookie") cookie: String, @Body body: PhraseSuggestion): PhrasebookResponse

    @POST("api/phrasebook")
    suspend fun savePhrase(@Header("Cookie") cookie: String, @Body body: PhraseSaveRequest): OkResponse

    @DELETE("api/phrasebook")
    suspend fun deletePhrase(@Header("Cookie") cookie: String, @Query("id") id: String): OkResponse
}
