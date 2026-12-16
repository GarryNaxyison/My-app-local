package ru.neriva.app.data.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import kotlinx.coroutines.flow.Flow

@Dao
interface PhrasebookDao {
    @Query("SELECT * FROM phrasebook WHERE profile = :profile ORDER BY createdAt DESC")
    fun observeAll(profile: String): Flow<List<PhrasebookEntity>>

    @Query("SELECT * FROM phrasebook WHERE profile = :profile ORDER BY createdAt DESC")
    suspend fun getAll(profile: String): List<PhrasebookEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAll(items: List<PhrasebookEntity>)

    @Query("DELETE FROM phrasebook WHERE profile = :profile")
    suspend fun clear(profile: String)

    @Transaction
    suspend fun replaceAll(profile: String, items: List<PhrasebookEntity>) {
        require(items.all { it.profile == profile })
        clear(profile)
        insertAll(items)
    }
}
