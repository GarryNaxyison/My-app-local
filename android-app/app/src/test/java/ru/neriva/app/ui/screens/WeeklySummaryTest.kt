package ru.neriva.app.ui.screens

import java.time.LocalDate
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.Assert.*
import org.junit.Test
import ru.neriva.app.data.api.ProgressEnvelope
import ru.neriva.app.data.repo.WeeklyExample

class WeeklySummaryTest {
    private val json = Json { ignoreUnknownKeys = true }
    private val today = LocalDate.of(2026, 1, 3)

    @Test fun countsOnlyTrainingInTheLastSevenCalendarDays() {
        val data = json.decodeFromString<ProgressEnvelope>("""{"user":{"xp":22,"habit_log":{
            "2025-12-27":{"voice":1},"2025-12-28":{"lessons":2,"practice":1},
            "2025-12-29":{"login":true},"2025-12-30":{"practice":1},"2026-01-01":{"complete":true},
            "2026-01-03":{"voice":1},"2026-01-04":{"lessons":1},"bad":{"practice":1}
        }}}""").user
        assertEquals(listOf(true, false, true, false, true, false, true), data.trainingWeek(today))
        assertNull(data.copy(habitLog = null).trainingWeek(today))
        assertEquals(0, data.copy(habitLog = emptyMap()).trainingWeek(today)!!.count { it })
    }

    @Test fun profileDateWinsOverDeviceDateWithFallbackForOlderServers() {
        val server = json.decodeFromString<ProgressEnvelope>("""{"user":{"xp":10,"habit_today":"2026-01-04"}}""").user
        assertEquals(today.plusDays(1), server.weekEnding(today))
        assertEquals(today, server.copy(habitToday = null).weekEnding(today))
        assertEquals(today, server.copy(habitToday = "invalid").weekEnding(today))
    }

    @Test fun localExampleExpiresAndDoesNotCrossAccountsOrLanguages() {
        val now = 1800000000000L
        val week = 604800000L
        val scope = WeeklyExample.scopeFor("account-A", "en")
        val saved = WeeklyExample.create(scope, "  She reads books every evening.  ", now)!!
        val stored = json.encodeToString(saved)
        assertFalse(stored.contains("account-A"))
        val example = json.decodeFromString<WeeklyExample>(stored)
        assertEquals("She reads books every evening.", example.answerFor("account-A", "en", now + week - 1))
        assertNull(example.answerFor("account-A", "en", now + week))
        assertNull(example.answerFor("account-A", "en", now - 1))
        assertNull(example.answerFor("account-B", "en", now))
        assertNull(example.answerFor("account-A", "fr", now))
        assertNull(example.answerFor("", "en", now))
        assertNull(WeeklyExample.scopeFor(null, "en"))
        assertNull(WeeklyExample.scopeFor("account-A", ""))
        assertNull(WeeklyExample.create(null, "test", now))
        assertNull(WeeklyExample.create(scope, " ", now))
        assertNull(WeeklyExample.create(scope, "x".repeat(257), now))
    }
}
