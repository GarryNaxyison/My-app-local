package ru.neriva.app.data.api

import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.POST
import retrofit2.http.Query

/** Notes are sent only with the credentials captured for their actor. */
internal interface PhrasebookApi {
    @POST("api/auth/logout")
    suspend fun logout(@Header("Cookie") cookie: String): OkResponse

    @POST("api/auth/delete-account")
    suspend fun deleteAccount(@Header("Cookie") cookie: String, @Body body: DeleteAccountRequest): OkResponse

    @GET("api/phrasebook")
    suspend fun getPhrasebook(@Header("Cookie") cookie: String): PhrasebookResponse

    @POST("api/phrasebook/suggestion")
    suspend fun saveSuggestion(@Header("Cookie") cookie: String, @Body body: PhraseSuggestion): PhrasebookResponse

    @POST("api/phrasebook")
    suspend fun savePhrase(@Header("Cookie") cookie: String, @Body body: PhraseSaveRequest): OkResponse

    @DELETE("api/phrasebook")
    suspend fun deletePhrase(@Header("Cookie") cookie: String, @Query("id") id: String): OkResponse
}
