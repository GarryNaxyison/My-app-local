package ru.neriva.app.ui.screens

import kotlinx.coroutines.runBlocking
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.Assert.*
import org.junit.Test
import ru.neriva.app.data.model.*
import ru.neriva.app.data.repo.*

class OfflineStudyTest {
    private val card = StudyCard("phrase:example", "Private title", "Private answer")
    @Test fun tripMergePreservesSelectionAndQueueAndRejectsOverflow() {
        val initial = StudyState(cards = listOf(card)).grade(true)
        val merged = initial.withTrip()
        assertEquals(merged, merged.withTrip())
        assertEquals(initial.pending, merged.pending)
        assertEquals(card, merged.cards.last())
        assertEquals(travelCards, merged.cards.take(3))
        val full = StudyState(cards = List(100) { card.copy(id = it.toString()) })
        assertThrows(IllegalArgumentException::class.java) { full.withTrip() }
    }

    @Test fun vocabularyStartsAtZeroAndStopsAtOneHundred() = runBlocking {
        val pages = mutableListOf<Int>()
        val words = studyWords { page ->
            pages.add(page)
            ru.neriva.app.data.api.VocabularyResponse(
                items = List(10) { VocabularyItem(word = "$page-$it") }, totalPages = 12,
            )
        }
        assertEquals((0..9).toList(), pages)
        assertEquals("0-0", words.first().word)
        assertEquals("9-9", words.last().word)
    }

    @Test fun travelEventsReplayInOrderWithoutRepeatingStages() = runBlocking {
        val s = store()
        s.activate("one")
        val start = s.update("one") { it.startTrip().startTrip().answerTravel("menu") }
        assertEquals(listOf("travel_started"), start.events.map { it.stage })
        val done = s.update("one") {
            it.answerTravel("reservation").answerTravel("ticket").answerTravel("menu")
                .trackTrip("travel_scene").trackTrip("travel_scene").trackTrip("travel_review")
        }
        assertEquals(1, done.events.map { it.attemptId }.distinct().size)
        s.syncStudyEvents("one") { false }
        val restored = store()
        val stages = mutableListOf<String>()
        restored.syncStudyEvents("one") { stages.add(it.stage) }
        assertEquals(listOf("travel_started","travel_completed","travel_scene","travel_review"), stages)
        assertTrue(restored.read("one").trackTrip("travel_review").events.isEmpty())
        val restart = restored.update("one") { it.startTrip(restart = true) }
        assertNotEquals(start.events.single().attemptId, restart.events.single().attemptId)
        assertEquals(0, restart.step)
    }

    @Test fun switchingAccountsDuringDeliveryKeepsTheOriginalStudyEvent() = runBlocking {
        val s = store()
        s.activate("one")
        val original = s.update("one") { it.startTrip() }.events.single()
        s.syncStudyEvents("one") {
            assertEquals("one", it.owner)
            s.activate("two")
            true
        }
        assertTrue(s.read("two").events.isEmpty())
        s.activate("one")
        assertEquals(original, s.read("one").events.single())
    }

    @Test fun catalogChoicesStaySeparateFromTripProgress() = runBlocking {
        val s = store()
        s.activate("one")
        val started = s.update("one") { it.startTrip() }
        val next = s.update("one") { it.chooseScene(RoleplayScene.JOB_INTERVIEW.id) }
        assertEquals(started.tripId, next.tripId)
        assertEquals(started.tracked, next.tracked)
        val event = next.events.last()
        assertEquals("roleplay_selected", event.stage)
        assertEquals("", event.attemptId)
        assertEquals("job-interview", event.format)
        assertEquals(next, next.chooseScene(RoleplayScene.JOB_INTERVIEW.id))
        val sent = mutableListOf<String>()
        store().syncStudyEvents("one") { sent.add(it.stage) }
        assertEquals(listOf("travel_started", "roleplay_selected"), sent)
    }

    @Test fun lessonNeedsARealTaskAndMatchingFeedback() = runBlocking {
        val s = store()
        s.activate("one")
        val id = java.util.UUID.randomUUID().toString()
        val initial = StudyState().startTrip()
        assertEquals(initial, initial.beginLesson(id, " "))
        val active = s.update("one") { initial.beginLesson(id, "Private prompt") }
        assertEquals(active, active.beginLesson(id, "Private prompt"))
        assertEquals(active, active.finishLesson(id, "  "))
        assertEquals(active, active.finishLesson("different", "Private feedback"))
        val done = store().update("one") { it.finishLesson(id, "Private feedback") }
        assertEquals(done, done.finishLesson(id, "Private feedback"))
        assertEquals(initial.tripId, done.tripId)
        assertFalse(Json.encodeToString(done).contains("Private"))
        val events = done.events.drop(1)
        assertEquals(listOf("lesson_started","answer_checked"), events.map { it.stage })
        assertEquals(listOf("", "text"), events.map { it.format })
        assertTrue(events.all { it.attemptId == id })
    }

    @Test fun lateDeletionOnlyRemovesTheRequestedProfilesDeck() {
        val s = store()
        s.activate("first")
        s.update("first") { it.copy(cards = listOf(card)) }
        s.activate("second")
        val second = s.update("second") { it.withTrip().grade(true) }
        s.deleteProfile("first")
        assertEquals("second", s.owner)
        assertEquals(second, s.read("second"))
        s.activate("first")
        assertTrue(s.read("first").cards.isEmpty())
    }

    private val data = mutableMapOf<String, String>()
    private fun store() = StudyStore(data::get) { key, value ->
        if (value == null) data.remove(key) else data[key] = value
    }

    @Test fun accountAndRouteProgressAreIsolated() {
        val s = store()
        s.activate("first")
        s.update("first") { it.copy(cards = listOf(card)).answerTravel("menu") }
        assertEquals(0, s.read("first").step)
        s.update("first") { it.answerTravel("reservation") }
        assertEquals(1, store().read("first").step)
        s.activate("second")
        assertTrue(s.read("second").cards.isEmpty())
        assertEquals(0, s.read("second").step)
        assertThrows(IllegalStateException::class.java) { s.read("first") }
        s.activate("first")
        s.update("first") { it.answerTravel("ticket").answerTravel("menu") }
        assertEquals(3, s.read("first").step)
        s.clearActive(delete = true)
        assertNull(s.owner)
        s.activate("first")
        assertTrue(s.read("first").cards.isEmpty())
    }

    @Test fun onlyAuthenticatedOwnersCanOpenTheDeck() {
        assertNull(SessionData(account = AccountInfo(login="old")).studyOwner())
        assertEquals("learner", SessionData(authenticated=true,account=AccountInfo(login="learner")).studyOwner())
        assertEquals("123", SessionData(authenticated=true,user=UserProfile(telegramAccount=TelegramAccount(id=123))).studyOwner())
    }

    @Test fun bothOutcomesSurviveFailedSyncAndReplay() = runBlocking {
        val s = store()
        s.activate("learner")
        s.update("learner") { it.copy(cards = listOf(card)).grade(false).grade(true) }
        val before = store().read("learner").pending
        assertEquals(listOf(false,true), before.map { it.remembered })
        assertEquals(2, before.map { it.id }.distinct().size)
        assertTrue(before.all { it.cardId.matches(Regex("[a-f0-9]{64}")) })
        s.sync("learner") { batch ->
            val json = Json.encodeToString(batch)
            assertFalse(json.contains("Private"))
            assertFalse(json.contains("phrase:example"))
            assertTrue(json.contains("card_id"))
            0
        }
        assertEquals(before, s.read("learner").pending)
        s.sync("learner") { batch ->
            s.update("learner") { it.grade(true) }
            batch.attempts.size
        }
        assertEquals(1, s.read("learner").pending.size)
    }

    @Test fun syncBatchesAndStopsAfterOwnerChange() = runBlocking {
        val s = store()
        s.activate("one")
        s.update("one") { state -> (1..101).fold(state.copy(cards=listOf(card))) { d,_ -> d.grade(true) } }
        val sizes = mutableListOf<Int>()
        s.sync("one") { sizes += it.attempts.size; it.attempts.size }
        assertEquals(listOf(100,1), sizes)
        s.update("one") { it.grade(false) }
        s.sync("one") { s.activate("two"); 1 }
        assertTrue(s.read("two").pending.isEmpty())
        s.activate("one")
        assertEquals(1, s.read("one").pending.size)
    }

    @Test fun deckSkipsEmptyAnswersAndDuplicates() {
        val deck = studyCards(listOf(PhrasebookItem("p","hello",""),PhrasebookItem("q","hi","привет")),
            listOf(VocabularyItem("a","hello","привет"),VocabularyItem("a","hello","привет")))
        assertEquals(listOf("hi","hello"),deck.map { it.title })
    }
}
