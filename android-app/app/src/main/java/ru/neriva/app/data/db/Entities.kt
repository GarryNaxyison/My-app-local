package ru.neriva.app.data.db

import androidx.room.Entity

@Entity(tableName = "phrasebook", primaryKeys = ["profile", "id"])
data class PhrasebookEntity(
    val id: String,
    val phrase: String,
    val translation: String?,
    val note: String?,
    val source: String?,
    val language: String?,
    val createdAt: String?,
    val profile: String,
)
