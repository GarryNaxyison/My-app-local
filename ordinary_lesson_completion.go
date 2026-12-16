package main

import (
	"errors"
	"log"
	"maps"
	"slices"
	"strings"
	"time"
)

var errOrdinaryLessonChanged = errors.New("active lesson changed; reopen the lesson before sending another answer")

// Only completed checks consume the ordinary lesson and its optional voice allowance.
// The task text alone is not a version: sequential lessons can contain the same prompt.
func sameOrdinaryLesson(current, expected userState) bool {
	return strings.TrimSpace(expected.LastLessonPrompt) != "" &&
		current.LastLessonPrompt == expected.LastLessonPrompt &&
		current.LastLessonAttemptID == expected.LastLessonAttemptID &&
		current.Mode == expected.Mode &&
		current.LessonCount == expected.LessonCount &&
		current.LearningLanguage == expected.LearningLanguage &&
		current.InterfaceLanguage == expected.InterfaceLanguage &&
		current.Level == expected.Level &&
		slices.Equal(current.LessonHistory, expected.LessonHistory)
}

func ordinaryLessonReward(user userState, fromVoice bool) (xp, voice int) {
	if strings.TrimSpace(user.Mode) == "lesson" {
		xp = 20
	}
	if fromVoice {
		xp += 3
		voice = 1
	}
	return xp, voice
}

func (s *sqliteStore) completeWebLesson(expected userState, fromVoice bool, entries []mistakeEntry, receipt *ordinaryLessonReceipt) error {
	if strings.TrimSpace(expected.LastLessonPrompt) == "" || !receipt.matches(expected) {
		return errOrdinaryLessonChanged
	}
	now := time.Now().UTC()
	stamp, day := formatDBTime(now), todayUTC(now)
	xp, voice := ordinaryLessonReward(expected, fromVoice)
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	// Match the evaluated lesson and update only its own fields. An intervening
	// switch or another completed check cannot change a new task or its budget.
	result, err := tx.Exec(`UPDATE users SET
		xp=xp+?1, lesson_count=lesson_count+1, voice_count=voice_count+?2,
		lessons_today=CASE WHEN daily_date=?3 THEN lessons_today+1 ELSE 1 END,
		practice_today=CASE WHEN daily_date=?3 THEN practice_today ELSE 0 END,
		voice_today=CASE WHEN daily_date=?3 THEN voice_today+?2 ELSE ?2 END,
		daily_date=?3, mode='idle', last_lesson_prompt='', lesson_attempt_id='', updated_at=?4
		WHERE telegram_id=?5 AND last_lesson_prompt=?6 AND mode=?7 AND lesson_count=?8
		  AND learning_language=?9 AND interface_language=?10 AND level=?11 AND lesson_history=?12 AND lesson_attempt_id=?16
		  AND (?2=0 OR (plan=?13 AND COALESCE(premium_until,'')=?14
		    AND (CASE WHEN daily_date=?3 THEN voice_today ELSE 0 END) < ?15))`,
		xp, voice, day, stamp, expected.TelegramID, expected.LastLessonPrompt, expected.Mode, expected.LessonCount,
		expected.LearningLanguage, expected.InterfaceLanguage, expected.Level, stringListJSON(trimLessonHistory(expected.LessonHistory)),
		expected.Plan, formatDBTime(expected.PremiumUntil), voiceLimitFor(expected), expected.LastLessonAttemptID)
	if err != nil {
		return err
	}
	changed, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if changed == 0 {
		return errOrdinaryLessonChanged
	}
	for _, entry := range entries {
		entry.Language = normalizeLearningLanguage(expected.LearningLanguage)
		consumed, err := sqliteLessonTextTransferConsumed(tx, expected.TelegramID, entry)
		if err != nil {
			return err
		}
		if consumed {
			continue
		}
		if _, err := tx.Exec(`INSERT INTO mistakes (telegram_id,word,language,correction,explanation,added_at)
			VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING`, expected.TelegramID, entry.Word,
			entry.Language, entry.Correction, entry.Explanation, formatDBTime(entry.AddedAt)); err != nil {
			return err
		}
	}
	if len(entries) > 0 {
		if _, err := tx.Exec(`DELETE FROM mistakes WHERE telegram_id=?1 AND rowid IN (
			SELECT rowid FROM mistakes WHERE telegram_id=?1 ORDER BY julianday(added_at) DESC,rowid DESC LIMIT -1 OFFSET 200)`, expected.TelegramID); err != nil {
			return err
		}
	}
	var timezone userState
	if err := tx.QueryRow(`SELECT reminder_utc_offset,timezone_selected FROM users WHERE telegram_id=?`, expected.TelegramID).
		Scan(&timezone.ReminderUTCOffset, &timezone.TimezoneSelected); err != nil {
		return err
	}
	if _, err := tx.Exec(`INSERT INTO habit_days (telegram_id,habit_date,login,complete,claimed,claimed_at,lessons,practice,voice,updated_at)
		SELECT telegram_id,?,1,CASE WHEN lessons_today>=1 AND practice_today>=1 AND voice_today>=1 THEN 1 ELSE 0 END,
			0,'',lessons_today,practice_today,voice_today,?
		FROM users WHERE telegram_id=?
		ON CONFLICT(telegram_id,habit_date) DO UPDATE SET login=1,complete=MAX(habit_days.complete,excluded.complete),
			lessons=excluded.lessons,practice=excluded.practice,voice=excluded.voice,updated_at=excluded.updated_at`,
		localDateForUser(timezone, now), stamp, expected.TelegramID); err != nil {
		return err
	}
	if receipt != nil {
		if _, err := tx.Exec(`INSERT INTO ordinary_lesson_receipts
			(telegram_id,attempt_id,learning_language,interface_language,fingerprint,result_json,expires_at)
			VALUES (?,?,?,?,?,?,?) ON CONFLICT(telegram_id) DO UPDATE SET
			attempt_id=excluded.attempt_id,learning_language=excluded.learning_language,interface_language=excluded.interface_language,
			fingerprint=excluded.fingerprint,result_json=excluded.result_json,expires_at=excluded.expires_at`,
			expected.TelegramID, receipt.AttemptID, receipt.Language, receipt.Interface, receipt.Fingerprint,
			[]byte(receipt.Result), now.Add(ordinaryLessonReceiptTTL).Unix()); err != nil {
			return err
		}
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	if !expected.isPremium(now) {
		s.recordTransferOutcome(expected.TelegramID, now, transferDelta{Completed: 1})
	}
	if _, err := s.rewardReferralLevel(expected.TelegramID); err != nil {
		log.Printf("ordinary lesson referral reward pending for user %d: %v", expected.TelegramID, err)
	}
	return nil
}

func (s *jsonStore) completeWebLesson(expected userState, fromVoice bool, entries []mistakeEntry, receipt *ordinaryLessonReceipt) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	previous, ok := s.users[expected.TelegramID]
	if !ok || !sameOrdinaryLesson(previous, expected) || !receipt.matches(expected) {
		return errOrdinaryLessonChanged
	}
	user := previous
	now := time.Now().UTC()
	if user.DailyDate != todayUTC(now) {
		user.DailyDate = todayUTC(now)
		user.LessonsToday, user.PracticeToday, user.VoiceToday = 0, 0, 0
	}
	if fromVoice && user.VoiceToday >= voiceLimitFor(user) {
		return errOrdinaryLessonChanged
	}
	xp, voice := ordinaryLessonReward(user, fromVoice)
	user.XP += xp
	user.LessonCount++
	user.LessonsToday++
	user.VoiceCount += voice
	user.VoiceToday += voice
	user.Mode, user.LastLessonPrompt, user.LastLessonAttemptID, user.UpdatedAt = "idle", "", "", now
	if receipt != nil {
		copy := *receipt
		copy.ExpiresAt = now.Add(ordinaryLessonReceiptTTL).Unix()
		user.LastLessonReceipt = &copy
	}
	if len(entries) > 0 {
		user.Mistakes = slices.Clone(previous.Mistakes)
		existing := make(map[[3]string]bool, len(user.Mistakes))
		for _, entry := range user.Mistakes {
			existing[[3]string{normalizeLearningLanguage(entry.Language), entry.Word, entry.Correction}] = true
		}
		for _, entry := range entries {
			entry.Language = normalizeLearningLanguage(user.LearningLanguage)
			if jsonLessonTextTransferConsumed(previous.MistakeTransfers, entry) {
				continue
			}
			key := [3]string{entry.Language, entry.Word, entry.Correction}
			if !existing[key] {
				user.Mistakes = append(user.Mistakes, entry)
				existing[key] = true
			}
		}
		if len(user.Mistakes) > 200 {
			user.Mistakes = user.Mistakes[len(user.Mistakes)-200:]
		}
	}
	user.HabitLog = maps.Clone(previous.HabitLog)
	recordHabitDay(&user, now, true)
	s.users[user.TelegramID] = user
	inviter, inviterExists := s.users[user.InvitedBy]
	s.rewardReferralLevelLocked(user.TelegramID, now)
	if err := s.saveOrdinaryLessonUsersLocked(); err != nil {
		if inviterExists {
			s.users[user.InvitedBy] = inviter
		}
		s.users[user.TelegramID] = previous
		return err
	}
	return nil
}
