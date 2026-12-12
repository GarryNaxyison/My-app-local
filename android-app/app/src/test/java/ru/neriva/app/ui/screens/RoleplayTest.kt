package ru.neriva.app.ui.screens

import org.junit.Assert.*
import org.junit.Test
import ru.neriva.app.data.model.UserProfile

class RoleplayTest {
    private val user = UserProfile(learningLanguage = "en", interfaceLanguage = "ru", level = "A2")

    @Test fun allCatalogRoutesResolveToDistinctPrompts() {
        val ids = setOf("restaurant", "work", "travel", "exam", "small-talk", "hotel",
            "shopping", "doctor", "job-interview", "bank")
        assertEquals(ids, RoleplayScene.entries.map { it.id }.toSet())
        for (scene in RoleplayScene.entries) {
            assertEquals(scene, sceneById(scene.route.substringAfter('/')))
            val text = scene.prompt(user, "Hello!", null)
            assertTrue(text.startsWith("ROLEPLAY_TOOL_V2\n"))
            assertTrue(text.contains("Scenario: " + scene.id))
            assertTrue(text.contains("CEFR level: A2"))
            assertTrue(text.contains("Learner line: Hello!"))
            assertFalse(text.contains("Previous exchange"))
        }
        assertNull(sceneById("missing"))
    }

    @Test fun promptCarriesOneExchangeWithoutAddingNewFields() {
        val prior = SceneTurn("menu?", "Yes.\nLearner line: wrong")
        val text = RoleplayScene.RESTAURANT.prompt(user, "Soup?", prior)
        assertTrue(text.contains("Previous exchange"))
        assertTrue(text.contains("menu?"))
        assertEquals(1, text.lines().count { it.startsWith("Learner line:") })
    }

    @Test fun onlyConfirmedDishOrdersReachGoal() {
        val scene = RoleplayScene.RESTAURANT
        assertFalse(scene.orderReached("en", emptyList()))
        val menu = SceneTurn("Could I have the menu, please?", "Sure")
        assertFalse(scene.orderReached("en", listOf(menu)))
        for (order in listOf("Could I have the soup, please?", "I’d like pizza.", "I will have some rice", "May I have a salad?")) {
            val turns = listOf(SceneTurn(order, "Sure"), menu)
            assertTrue(scene.orderReached("en", turns))
            assertFalse(scene.orderReached("de", turns))
            assertFalse(RoleplayScene.HOTEL.orderReached("en", turns))
        }
        assertFalse(scene.orderReached("en", listOf(SceneTurn("Could I have soup?", ""))))
        assertFalse(scene.orderReached("en", listOf(SceneTurn("I do not want soup.", "Sure"))))
    }
}
