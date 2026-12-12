package ru.neriva.app.ui.screens

import org.junit.Assert.*
import org.junit.Test

class AuthFormTest {
    @Test fun inviteCanBeSkippedOrRemoved() {
        assertNull(inviteCode(false, "ABC23456"))
        assertNull(inviteCode(true, "  "))
        assertEquals("ABC23456", inviteCode(true, " ABC23456 "))
    }

    @Test fun onlySubmitWithRequiredChallenge() {
        assertFalse(authReady(false, false, ""))
        assertTrue(authReady(true, false, ""))
        assertFalse(authReady(true, true, ""))
        assertTrue(authReady(true, true, "verified"))
    }
}
