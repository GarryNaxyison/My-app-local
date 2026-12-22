package main

import (
	"path/filepath"
	"testing"
	"time"
)

func TestSQLiteSimpleUserUpdatesDoNotRewriteCollections(t *testing.T) {
	store, err := newSQLiteStore(filepath.Join(t.TempDir(), "test.sqlite"), "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.db.Close() })

	if _, err := store.getOrCreateUser(123, "tester"); err != nil {
		t.Fatal(err)
	}
	if _, _, err := store.addLearnedWord(123, vocabWord{ID: "en:hello", Language: "en", English: "hello", Russian: "привет"}); err != nil {
		t.Fatal(err)
	}
	if _, err := store.db.Exec(`CREATE TABLE audit_deletes (table_name TEXT NOT NULL)`); err != nil {
		t.Fatal(err)
	}
	if _, err := store.db.Exec(`CREATE TRIGGER audit_learned_word_deletes AFTER DELETE ON learned_words BEGIN INSERT INTO audit_deletes (table_name) VALUES ('learned_words'); END`); err != nil {
		t.Fatal(err)
	}

	for name, action := range map[string]func() error{
		"getOrCreateUser":      func() error { _, err := store.getOrCreateUser(123, "tester"); return err },
		"setMode":              func() error { return store.setMode(123, "practice") },
		"setInterfaceLanguage": func() error { return store.setInterfaceLanguage(123, "es") },
		"setLearningLanguage":  func() error { return store.setLearningLanguage(123, "de") },
		"setUserLevel":         func() error { return store.setUserLevel(123, "B1") },
		"setLearningFocus":     func() error { return store.setLearningFocus(123, "travel") },
		"setNavigationLayout": func() error {
			return store.setNavigationLayout(123, navigationLayout{MobilePinned: []string{"home", "tools"}})
		},
		"setReminderEnabled": func() error { return store.setReminderEnabled(123, false) },
		"setTimezone":        func() error { return store.setTimezone(123, 240) },
		"markReminderSent":   func() error { return store.markReminderSent(123, "2026-06-15") },
	} {
		if _, err := store.db.Exec(`DELETE FROM audit_deletes`); err != nil {
			t.Fatal(err)
		}
		if err := action(); err != nil {
			t.Fatalf("%s() error = %v", name, err)
		}
		var deletes int
		if err := store.db.QueryRow(`SELECT COUNT(*) FROM audit_deletes`).Scan(&deletes); err != nil {
			t.Fatal(err)
		}
		if deletes != 0 {
			t.Fatalf("%s rewrote learned_words with %d delete(s)", name, deletes)
		}
	}

	if err := store.setMode(123, "practice"); err != nil {
		t.Fatal(err)
	}
	if _, err := store.db.Exec(`DELETE FROM audit_deletes`); err != nil {
		t.Fatal(err)
	}
	if err := store.setMode(123, "practice"); err != nil {
		t.Fatal(err)
	}
	var deletes int
	if err := store.db.QueryRow(`SELECT COUNT(*) FROM audit_deletes`).Scan(&deletes); err != nil {
		t.Fatal(err)
	}
	if deletes != 0 {
		t.Fatalf("setMode with unchanged value rewrote learned_words with %d delete(s)", deletes)
	}
}

func TestSQLiteStartupPreservesLearningProgressWithoutLegacyMarker(t *testing.T) {
	store, err := newSQLiteStore(filepath.Join(t.TempDir(), "reset.sqlite"), "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.db.Close() })
	if _, err := store.getOrCreateUser(987, "reset tester"); err != nil {
		t.Fatal(err)
	}
	if _, err := store.createWebAccount(987, "reset-tester", "test-password-hash"); err != nil {
		t.Fatal(err)
	}
	if err := store.setLearningLanguage(987, "de"); err != nil {
		t.Fatal(err)
	}
	if _, _, err := store.addLearnedWord(987, vocabWord{ID: "en:hello", Language: "en", English: "hello", Russian: "привет"}); err != nil {
		t.Fatal(err)
	}
	if err := store.addMistakes(987, "en", []mistakeEntry{{Word: "helo", Correction: "hello", Explanation: "spelling correction"}}); err != nil {
		t.Fatal(err)
	}
	if _, err := store.db.Exec(`INSERT INTO phrasebook_entries (telegram_id,id,phrase,translation,note,source,language,created_at) VALUES (987,'note-1','hello','привет','','manual','en','now')`); err != nil {
		t.Fatal(err)
	}
	if _, err := store.db.Exec(`UPDATE users SET level='B2', xp=900, lesson_count=4, practice_count=3, voice_count=2, word_lesson_count=5, word_game_count=6, lesson_history='old lesson', practice_history='old practice', learning_focus='travel' WHERE telegram_id=987`); err != nil {
		t.Fatal(err)
	}
	if _, err := store.db.Exec(`DELETE FROM app_migrations WHERE migration_id='2026-10-17-reset-learning-progress'`); err != nil {
		t.Fatal(err)
	}
	if err := store.init(); err != nil {
		t.Fatal(err)
	}
	var level, learningLanguage, focus, lessonHistory string
	var xp, lessons, practices, voices, wordLessons, wordGames, learned, mistakes, notes int
	if err := store.db.QueryRow(`SELECT level,learning_language,learning_focus,lesson_history,xp,lesson_count,practice_count,voice_count,word_lesson_count,word_game_count FROM users WHERE telegram_id=987`).Scan(&level, &learningLanguage, &focus, &lessonHistory, &xp, &lessons, &practices, &voices, &wordLessons, &wordGames); err != nil {
		t.Fatal(err)
	}
	if level != "B2" || learningLanguage != "de" || focus != "travel" || lessonHistory != "old lesson" || xp != 900 || lessons != 4 || practices != 3 || voices != 2 || wordLessons != 5 || wordGames != 6 {
		t.Fatalf("user progress/profile after startup: level=%q language=%q focus=%q history=%q totals=%d", level, learningLanguage, focus, lessonHistory, xp+lessons+practices+voices+wordLessons+wordGames)
	}
	for table, dst := range map[string]*int{"learned_words": &learned, "mistakes": &mistakes, "phrasebook_entries": &notes} {
		if err := store.db.QueryRow(`SELECT COUNT(*) FROM ` + table + ` WHERE telegram_id=987`).Scan(dst); err != nil {
			t.Fatal(err)
		}
		if *dst != 1 {
			t.Fatalf("%s rows after startup = %d", table, *dst)
		}
	}
	var accountCount int
	if err := store.db.QueryRow(`SELECT COUNT(*) FROM web_accounts WHERE user_id=987`).Scan(&accountCount); err != nil {
		t.Fatal(err)
	}
	if accountCount != 1 {
		t.Fatalf("web account rows after startup = %d, want 1", accountCount)
	}
}

func TestSQLiteStoreUsesSingleConnectionPool(t *testing.T) {
	store, err := newSQLiteStore(filepath.Join(t.TempDir(), "test.sqlite"), "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.db.Close() })

	if got := store.db.Stats().MaxOpenConnections; got != 1 {
		t.Fatalf("sqlite max open connections = %d, want 1", got)
	}
}

func TestSQLiteStorePersistsTelegramUpdateOffset(t *testing.T) {
	databasePath := filepath.Join(t.TempDir(), "test.sqlite")
	store, err := newSQLiteStore(databasePath, "")
	if err != nil {
		t.Fatal(err)
	}

	if got, err := store.telegramUpdateOffset(); err != nil || got != 0 {
		t.Fatalf("initial telegram update offset = %d, %v; want 0, nil", got, err)
	}
	if err := store.advanceTelegramUpdateOffset(42); err != nil {
		t.Fatalf("advanceTelegramUpdateOffset() error = %v", err)
	}
	if err := store.advanceTelegramUpdateOffset(41); err != nil {
		t.Fatalf("advanceTelegramUpdateOffset() with stale update error = %v", err)
	}
	if err := store.db.Close(); err != nil {
		t.Fatal(err)
	}
	if err := store.aiTutorDB.Close(); err != nil {
		t.Fatal(err)
	}

	reopened, err := newSQLiteStore(databasePath, "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_ = reopened.db.Close()
		_ = reopened.aiTutorDB.Close()
	})

	if got, err := reopened.telegramUpdateOffset(); err != nil || got != 42 {
		t.Fatalf("persisted telegram update offset = %d, %v; want 42, nil", got, err)
	}
}

func TestSQLiteResetLearningStatePreservesAccountAndCommercialData(t *testing.T) {
	store, err := newSQLiteStore(filepath.Join(t.TempDir(), "test.sqlite"), "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.db.Close() })

	const userID int64 = 123
	hash, err := hashWebPassword("strong-password")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := store.createWebAccount(userID, "tester", hash); err != nil {
		t.Fatal(err)
	}
	user, err := store.getOrCreateUser(userID, "tester")
	if err != nil {
		t.Fatal(err)
	}
	user.Plan = "premium"
	user.PremiumUntil = time.Now().UTC().Add(30 * 24 * time.Hour)
	user.InvitedBy = 77
	user.ReferralCode = "KEEP123"
	user.ReferralCount = 4
	user.ReferralBalanceKopecks = 12345
	user.ReferralLevelRewarded = true
	user.LastPaymentChargeID = "charge-keep"
	user.Mode = "lesson"
	user.Level = "B2"
	user.XP = 500
	user.LessonCount = 9
	user.PracticeCount = 8
	user.VoiceCount = 7
	user.WordLessonCount = 6
	user.WordGameCount = 5
	user.DailyDate = "2026-07-05"
	user.LessonsToday = 3
	user.PracticeToday = 2
	user.VoiceToday = 1
	user.LessonHistory = []string{"old lesson"}
	user.PracticeHistory = []string{"old practice"}
	user.LastLessonPrompt = "old prompt"
	if err := store.saveUser(user); err != nil {
		t.Fatal(err)
	}
	if _, _, err := store.addLearnedWord(userID, vocabWord{ID: "en:hello", Language: "en", English: "hello", Russian: "привет"}); err != nil {
		t.Fatal(err)
	}
	if err := store.addMistakes(userID, "en", []mistakeEntry{{Word: "helo", Language: "en", Correction: "hello", AddedAt: time.Now().UTC()}}); err != nil {
		t.Fatal(err)
	}
	if _, err := store.addPhrasebookEntry(userID, phrasebookEntry{Phrase: "Hello there", Translation: "Привет", Source: "manual", Language: "en"}, false); err != nil {
		t.Fatal(err)
	}
	now := formatDBTime(time.Now().UTC())
	for _, stmt := range []string{
		`INSERT INTO daily_bonus_claims (telegram_id, claim_date, xp, created_at) VALUES (123, '2026-07-05', 20, '` + now + `')`,
		`INSERT INTO habit_days (telegram_id, habit_date, login, complete, claimed, claimed_at, lessons, practice, voice, updated_at) VALUES (123, '2026-07-05', 1, 1, 1, '` + now + `', 1, 1, 1, '` + now + `')`,
		`INSERT INTO tutor_lessons (id, learning_language, interface_language, level, lesson_number, topic, payload_json, created_at, updated_at) VALUES ('lesson-keep', 'en', 'ru', 'A1', 1, 'topic', '{}', '` + now + `', '` + now + `')`,
		`INSERT INTO tutor_user_lessons (telegram_id, lesson_id, assigned_at, completed_at, lesson_order) VALUES (123, 'lesson-keep', '` + now + `', '` + now + `', 1)`,
		`INSERT INTO ai_tutor_lessons (id, learning_language, interface_language, exact_level, level_band, theme, status, payload_json, fingerprint, created_at, updated_at) VALUES ('ai-lesson-keep', 'en', 'ru', 'A1', 'A1', 'topic', 'approved', '{}', 'fp', '` + now + `', '` + now + `')`,
		`INSERT INTO ai_tutor_sessions (id, telegram_id, lesson_id, surface, current_stage, status, started_at, updated_at) VALUES ('session-wipe', 123, 'ai-lesson-keep', 'web', 'story_intro', 'active', '` + now + `', '` + now + `')`,
		`INSERT INTO ai_tutor_answers (session_id, stage, answer_text, created_at) VALUES ('session-wipe', 'story_intro', 'answer', '` + now + `')`,
		`INSERT INTO ai_tutor_reviews (id, telegram_id, lesson_id, due_at, interval_code, status, created_at, updated_at) VALUES ('review-wipe', 123, 'ai-lesson-keep', '` + now + `', 'd1', 'scheduled', '` + now + `', '` + now + `')`,
		`INSERT INTO ai_tutor_word_reports (id, telegram_id, session_id, lesson_id, stage, word_index, original_word, original_translation, proposed_word, proposed_translation, comment, status, created_at, updated_at) VALUES ('report-wipe', 123, 'session-wipe', 'ai-lesson-keep', 'stage', 0, 'bad', 'bad', 'good', 'good', '', 'pending', '` + now + `', '` + now + `')`,
		`INSERT INTO referral_purchase_rewards (payment_id, buyer_id, direct_inviter_id, paid_kopecks, direct_reward_kopecks, created_at) VALUES ('reward-keep', 123, 77, 10000, 1000, '` + now + `')`,
	} {
		if _, err := store.db.Exec(stmt); err != nil {
			t.Fatalf("seed statement failed: %v\n%s", err, stmt)
		}
	}
	beforeReset, ok, err := store.getUser(userID)
	if err != nil || !ok {
		t.Fatalf("getUser before reset ok=%v err=%v", ok, err)
	}

	if err := store.resetLearningState(userID); err != nil {
		t.Fatalf("resetLearningState() error = %v", err)
	}

	for _, table := range []string{"mistakes", "learned_words", "phrasebook_entries", "daily_bonus_claims", "habit_days", "tutor_user_lessons", "ai_tutor_sessions", "ai_tutor_reviews", "ai_tutor_word_reports"} {
		var count int
		if err := store.db.QueryRow(`SELECT COUNT(*) FROM `+table+` WHERE telegram_id = ?`, userID).Scan(&count); err != nil {
			t.Fatalf("count %s: %v", table, err)
		}
		if count != 0 {
			t.Fatalf("%s rows after reset = %d, want 0", table, count)
		}
	}
	var answerRows int
	if err := store.db.QueryRow(`SELECT COUNT(*) FROM ai_tutor_answers WHERE session_id = 'session-wipe'`).Scan(&answerRows); err != nil {
		t.Fatal(err)
	}
	if answerRows != 0 {
		t.Fatalf("ai_tutor_answers rows after reset = %d, want 0", answerRows)
	}
	refreshed, ok, err := store.getUser(userID)
	if err != nil || !ok {
		t.Fatalf("getUser after reset ok=%v err=%v", ok, err)
	}
	if refreshed.Plan != beforeReset.Plan ||
		!refreshed.PremiumUntil.Equal(beforeReset.PremiumUntil) ||
		refreshed.InvitedBy != beforeReset.InvitedBy ||
		refreshed.ReferralCode != beforeReset.ReferralCode ||
		refreshed.ReferralCount != beforeReset.ReferralCount ||
		refreshed.ReferralBalanceKopecks != beforeReset.ReferralBalanceKopecks ||
		refreshed.ReferralLevelRewarded != beforeReset.ReferralLevelRewarded ||
		refreshed.LastPaymentChargeID != beforeReset.LastPaymentChargeID {
		t.Fatalf("commercial fields were not preserved: %#v", refreshed)
	}
	if refreshed.XP != 0 || refreshed.Mode != "idle" || refreshed.LessonCount != 0 || refreshed.PracticeCount != 0 || refreshed.VoiceCount != 0 || refreshed.WordLessonCount != 0 || refreshed.WordGameCount != 0 || refreshed.LessonsToday != 0 || refreshed.PracticeToday != 0 || refreshed.VoiceToday != 0 || refreshed.LastLessonPrompt != "" || len(refreshed.LessonHistory) != 0 || len(refreshed.PracticeHistory) != 0 {
		t.Fatalf("learning fields were not reset: %#v", refreshed)
	}
	var webAccounts, rewards int
	if err := store.db.QueryRow(`SELECT COUNT(*) FROM web_accounts WHERE user_id = ?`, userID).Scan(&webAccounts); err != nil {
		t.Fatal(err)
	}
	if err := store.db.QueryRow(`SELECT COUNT(*) FROM referral_purchase_rewards WHERE buyer_id = ?`, userID).Scan(&rewards); err != nil {
		t.Fatal(err)
	}
	if webAccounts != 1 || rewards != 1 {
		t.Fatalf("preserved rows web=%d rewards=%d, want 1 each", webAccounts, rewards)
	}
}

func TestSQLitePhrasebookNewestInsertionFirstWhenTimestampsTie(t *testing.T) {
	store, err := newSQLiteStore(filepath.Join(t.TempDir(), "test.sqlite"), "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.db.Close() })
	if _, err := store.getOrCreateUser(123, "tester"); err != nil {
		t.Fatal(err)
	}
	stamp := time.Date(2026, 1, 1, 0, 0, 0, 123000000, time.UTC)
	if _, err := store.addPhrasebookEntry(123, phrasebookEntry{ID: "a-first", Phrase: "First", CreatedAt: stamp, Note: "Personal"}, false); err != nil {
		t.Fatal(err)
	}
	items, err := store.addPhrasebookEntry(123, phrasebookEntry{ID: "z-second", Phrase: "Second", CreatedAt: stamp}, true)
	if err != nil || len(items) != 2 || items[0].ID != "z-second" || items[1].ID != "a-first" || items[1].Note != "Personal" {
		t.Fatalf("equal-time insert ordering or notes changed: %#v (%v)", items, err)
	}
}
