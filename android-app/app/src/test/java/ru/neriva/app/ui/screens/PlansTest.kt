package ru.neriva.app.ui.screens

import ru.neriva.app.data.api.NerivaApiClient
import ru.neriva.app.data.api.ProgressEnvelope
import ru.neriva.app.data.model.PremiumPlan
import org.junit.Assert.*
import org.junit.Test
import ru.neriva.app.data.model.SessionData

class PlansTest {
    private val wire = NerivaApiClient.json

    @Test(expected = kotlinx.serialization.SerializationException::class)
    fun nullRequiredProfileStillFails() {
        wire.decodeFromString<ProgressEnvelope>("""{"user":null}""")
    }

    @Test fun groupsMonthAndYearWithoutAssumingPurchasedDuration() {
        val plans = listOf(
            PremiumPlan(product="month", tier="premium", rubPrice=350),
            PremiumPlan(product="year", tier="premium", rubPrice=3200),
            PremiumPlan(product="free", tier="free", rubPrice=0),
            PremiumPlan(product="max", tier="platinum", starsPrice=400),
        )
        val groups = groupPlans(plans, "Premium")
        assertEquals(3, groups.size)
        assertTrue(groups.first().current)
        assertEquals(1, groups.count { it.current })
        assertEquals(listOf("month", "year"), groups.first().plans.map { it.product })
        assertFalse(groupPlans(plans, null).any { it.current })
        assertEquals(0, planRemaining(8, 3))
        assertEquals(3, planRemaining(2, 5))
    }

    @Test fun keepDraftUntilAccepted() {
        assertEquals("Try this", tutorDraftAfterCheck("Try this", false))
        assertEquals("Try this", tutorDraftAfterCheck("Try this", null))
        assertEquals("", tutorDraftAfterCheck("Try this", true))
    }

    @Test fun numericPricesInSession() {
        val session = wire.decodeFromString<SessionData>(
            """{"authenticated":true,"premium_plans":[{"tier":"premium","rub_price":350,"stars_price":180}]}"""
        )
        assertEquals(350, session.premium_plans!!.single().rubPrice)
    }

    @Test fun emptyListsFromServerDoNotBreakLogin() {
        val session = wire.decodeFromString<SessionData>(
            """{"authenticated":true,"user":{"phrasebook":null,"daily_bonus_claims":null,"referral_invitees":null},
                "premium_plans":[{"tier":"free","rub_price":0,"features":[],"locked_features":null}]}"""
        )
        assertTrue(session.authenticated)
        assertTrue(session.user!!.phrasebook.isEmpty())
    }
}
