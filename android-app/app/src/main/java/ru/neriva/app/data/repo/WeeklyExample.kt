package ru.neriva.app.data.repo

import android.content.SharedPreferences
import java.security.MessageDigest
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

@Serializable
internal data class WeeklyExample private constructor(
    val scope: String,
    val answer: String,
    val savedAt: Long,
) {
    fun expired(now: Long) = savedAt <= 0 || now < savedAt || now - savedAt >= 7L * 86400000

    fun answerFor(account: String?, language: String?, now: Long) =
        answer.takeIf { !expired(now) && scope == scopeFor(account, language) }

    companion object {
        const val KEY = "weekly_transfer_example"

        fun scopeFor(account: String?, language: String?): String? {
            if (account.isNullOrBlank() || language.isNullOrBlank()) return null
            return MessageDigest.getInstance("SHA-256").digest("$account:$language".toByteArray())
                .joinToString("") { "%02x".format(it) }
        }

        fun create(scope: String?, answer: String, now: Long): WeeklyExample? {
            if (scope.isNullOrBlank()) return null
            return answer.trim().takeIf { it.length in 1..256 }?.let { WeeklyExample(scope, it, now) }
        }

        fun save(prefs: SharedPreferences, scope: String?, answer: String) {
            val item = create(scope, answer, System.currentTimeMillis()) ?: return
            prefs.edit().putString(KEY, Json.encodeToString(item)).apply()
        }

        fun read(prefs: SharedPreferences, account: String?, language: String?): String? {
            val raw = prefs.getString(KEY, null) ?: return null
            val item = runCatching { Json.decodeFromString<WeeklyExample>(raw) }.getOrNull()
            val now = System.currentTimeMillis()
            if (item == null || item.expired(now)) {
                prefs.edit().remove(KEY).apply()
                return null
            }
            return item.answerFor(account, language, now)
        }
    }
}
