package ru.neriva.app.data.db

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

@Database(entities = [PhrasebookEntity::class], version = 2, exportSchema = false)
abstract class NerivaDatabase : RoomDatabase() {
    abstract fun phrasebookDao(): PhrasebookDao

    companion object {
        private val scopeNotes = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                // Version 1 only cached server rows and did not record their owner.
                db.execSQL("DROP TABLE phrasebook")
                db.execSQL(
                    """CREATE TABLE phrasebook (
                        id TEXT NOT NULL, phrase TEXT NOT NULL, translation TEXT, note TEXT,
                        source TEXT, language TEXT, createdAt TEXT, profile TEXT NOT NULL,
                        PRIMARY KEY(profile, id)
                    )""",
                )
            }
        }

        @Volatile private var instance: NerivaDatabase? = null

        fun getInstance(context: Context): NerivaDatabase {
            return instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    NerivaDatabase::class.java,
                    "neriva.db"
                ).addMigrations(scopeNotes).build().also { instance = it }
            }
        }
    }
}
