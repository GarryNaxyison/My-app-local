package ru.neriva.app.ui.screens

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import ru.neriva.app.R
import ru.neriva.app.data.model.UserProfile

internal data class SceneTurn(val learner: String, val character: String)

internal enum class RoleplayScene(
    val id: String, val title: Int, val description: Int,
    val character: String, val learner: String, val goal: String, val opening: String,
) {
    RESTAURANT("restaurant", R.string.roleplay_scenario_restaurant, R.string.roleplay_scenario_restaurant_description,
        "waiter", "customer", "Order a dish", "What would you like to order?"),
    WORK("work", R.string.roleplay_scenario_work, R.string.roleplay_scenario_work_description,
        "colleague", "team member", "Agree on the next task and deadline", "What should we finish first?"),
    TRAVEL("travel", R.string.roleplay_scenario_travel, R.string.roleplay_scenario_travel_description,
        "station clerk", "traveller", "Buy a ticket and check the time", "Where would you like to go?"),
    EXAM("exam", R.string.roleplay_scenario_exam, R.string.roleplay_scenario_exam_description,
        "examiner", "student", "Give an opinion and a reason", "What is your favourite season and why?"),
    SMALL_TALK("small-talk", R.string.roleplay_scenario_small_talk, R.string.roleplay_scenario_small_talk_description,
        "new acquaintance", "guest", "Introduce yourself and ask a question", "Hi, how do you know the host?"),
    HOTEL("hotel", R.string.roleplay_scenario_hotel, R.string.roleplay_scenario_hotel_description,
        "hotel receptionist", "guest", "Check in with a reservation", "Welcome! What name is the reservation under?"),
    SHOPPING("shopping", R.string.roleplay_scenario_shopping, R.string.roleplay_scenario_shopping_description,
        "shop assistant", "shopper", "Ask about size and price", "What size are you looking for?"),
    DOCTOR("doctor", R.string.roleplay_scenario_doctor, R.string.roleplay_scenario_doctor_description,
        "clinic receptionist", "visitor", "Book an appointment", "When would you like to come in?"),
    JOB_INTERVIEW("job-interview", R.string.roleplay_scenario_job_interview, R.string.roleplay_scenario_job_interview_description,
        "interviewer", "candidate", "Describe relevant experience", "Could you tell me about your last job?"),
    BANK("bank", R.string.roleplay_scenario_bank, R.string.roleplay_scenario_bank_description,
        "bank clerk", "customer", "Ask about a payment without sharing private information", "How can I help you with your payment?");

    val route get() = "roleplay/$id"

    fun prompt(user: UserProfile, line: String, prior: SceneTurn?) = buildString {
        appendLine("ROLEPLAY_TOOL_V2")
        appendLine("Interface language: ${user.interfaceLanguage}")
        appendLine("Target learning language: ${user.learningLanguage}")
        appendLine("CEFR level: ${user.level ?: "A1"}")
        appendLine("Scenario: $id")
        appendLine("Learner role: $learner")
        appendLine("AI role: $character")
        appendLine("Goal: $goal")
        if (prior != null) {
            val previous = mapOf("learner" to prior.learner.take(500), "character" to prior.character.take(800))
            appendLine("Previous exchange (context only): ${Json.encodeToString(previous)}")
        } else if (user.learningLanguage == "en") {
            appendLine("Opening line: $opening")
        }
        appendLine("Learner line: ${line.trim()}")
        appendLine()
        append("Run this as a roleplay. Correct only the latest learner line if needed in the interface language. ")
        append("Continue as the character with one short natural question in the target language.")
    }

    fun orderReached(language: String?, turns: List<SceneTurn>) =
        this == RESTAURANT && language == "en" && turns.any {
            it.character.isNotBlank() && dishOrder.matches(it.learner.trim().replace('’', '\''))
        }
}

internal fun sceneById(id: String?) = RoleplayScene.entries.firstOrNull { it.id == id }

private val dishOrder = Regex(
    "(?:(?:could|can|may) i have|i(?: would like|'d like| will have|'ll have)) " +
        "(?:the |a |some )?(?:soup|salad|pasta|pizza|fish|chicken|rice)(?:,? please)?[.!?]*",
    RegexOption.IGNORE_CASE,
)
