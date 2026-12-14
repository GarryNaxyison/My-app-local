package ru.neriva.app.data.api

import kotlinx.serialization.Serializable

@Serializable
data class PassageRequest(val text: String)

@Serializable
data class PassageWord(val word: String = "", val translation: String = "")

@Serializable
data class PassageResponse(
    val questions: List<String> = emptyList(),
    val scenario: String? = null,
    val words: List<PassageWord> = emptyList(),
)
