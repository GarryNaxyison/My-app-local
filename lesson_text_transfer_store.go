package main

import (
	"crypto/hmac"
	"database/sql"
	"errors"
	"maps"
	"strings"
	"time"
)

type lessonTextTransferStorage interface {
	lessonTextTransferOriginPresent(id int64, origin mistakeEntry) (bool, error)
	enrollLessonTextTransfer(actor lessonTextTransferActor, originID string, token lessonTextTransferToken, now time.Time) (time.Time, error)
	listLessonTextTransferMarkers(id int64) (map[string]mistakeTransferRecord, error)
	checkLessonTextTransfer(actor lessonTextTransferActor, originID string, token lessonTextTransferToken, text string, now time.Time) (lessonTextTransferResult, error)
}

type lessonTextTransferRowReader interface {
	QueryRow(string, ...any) *sql.Row
}

func lessonTextTransferOriginMatches(entry, expected mistakeEntry) bool {
	return lessonTextTransferVersion(entry) == lessonTextTransferVersion(expected)
}

func sqliteLessonTextTransferOriginPresent(q lessonTextTransferRowReader, id int64, origin mistakeEntry) (bool, error) {
	var selected int
	err := q.QueryRow(`SELECT 1 FROM mistakes
		WHERE telegram_id=? AND language='en' AND word=? AND correction=? AND added_at=? AND explanation=?`,
		id, origin.Word, origin.Correction, formatDBTime(origin.AddedAt), origin.Explanation).Scan(&selected)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

func (s *sqliteStore) lessonTextTransferOriginPresent(id int64, origin mistakeEntry) (bool, error) {
	return sqliteLessonTextTransferOriginPresent(s.db, id, origin)
}

func (s *jsonStore) lessonTextTransferOriginPresent(id int64, origin mistakeEntry) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, entry := range s.users[id].Mistakes {
		if entry.Language == "en" && lessonTextTransferOriginMatches(entry, origin) {
			return true, nil
		}
	}
	return false, nil
}

func verifyLessonTextTransferEnrollment(actor lessonTextTransferActor, originID string, token lessonTextTransferToken, source *ordinaryLessonTextRetrySource, now time.Time) (mistakeEntry, bool) {
	entry, ok := source.retryCorrection()
	if !ok || entry.AddedAt.IsZero() || token.claim != source.AttemptID || token.expires != source.ExpiresAt ||
		token.expires <= now.Unix() || mistakeLearningReviewID(entry) != originID {
		return mistakeEntry{}, false
	}
	expected := lessonTextTransferEnrollmentToken(actor, source, entry)
	return entry, hmac.Equal(token.proof, expected.proof)
}

func sqliteLessonTextTransferMarker(q lessonTextTransferRowReader, id int64, key string) (mistakeTransferRecord, error) {
	var marker mistakeTransferRecord
	err := q.QueryRow(`SELECT language,corrected_at,completed_at FROM mistake_transfers
		WHERE telegram_id=? AND review_id=? AND language=?`, id, key, lessonTextTransferLanguage).
		Scan(&marker.Language, &marker.CorrectedAt, &marker.CompletedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return mistakeTransferRecord{}, nil
	}
	return marker, err
}

func (s *sqliteStore) enrollLessonTextTransfer(actor lessonTextTransferActor, originID string, token lessonTextTransferToken, now time.Time) (time.Time, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return time.Time{}, err
	}
	defer tx.Rollback()

	source, err := readSQLiteOrdinaryLessonTextRetry(tx, actor.id, token.claim, now)
	if err != nil {
		return time.Time{}, err
	}
	origin, ok := verifyLessonTextTransferEnrollment(actor, originID, token, source, now)
	if !ok {
		return time.Time{}, nil
	}
	present, err := sqliteLessonTextTransferOriginPresent(tx, actor.id, origin)
	if err != nil || !present {
		return time.Time{}, err
	}
	key := lessonTextTransferRecordID(origin)
	if _, err := tx.Exec(`INSERT INTO mistake_transfers(telegram_id,review_id,language,corrected_at)
		VALUES(?,?,?,?) ON CONFLICT(telegram_id,review_id) DO NOTHING`,
		actor.id, key, lessonTextTransferLanguage, formatDBTime(now)); err != nil {
		return time.Time{}, err
	}
	marker, err := sqliteLessonTextTransferMarker(tx, actor.id, key)
	if err != nil || marker.CompletedAt != "" || lessonTextTransferDue(marker).IsZero() {
		return time.Time{}, err
	}
	if err := tx.Commit(); err != nil {
		return time.Time{}, err
	}
	return lessonTextTransferDue(marker), nil
}

func (s *jsonStore) enrollLessonTextTransfer(actor lessonTextTransferActor, originID string, token lessonTextTransferToken, now time.Time) (time.Time, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	previous := s.users[actor.id]
	source := ordinaryLessonTextRetryFromUser(previous, token.claim, now)
	origin, ok := verifyLessonTextTransferEnrollment(actor, originID, token, source, now)
	if !ok {
		return time.Time{}, nil
	}
	key := lessonTextTransferRecordID(origin)
	if index := findLessonTextTransferOrigin(previous.Mistakes, originID, key); index < 0 {
		return time.Time{}, nil
	}
	if marker, exists := previous.MistakeTransfers[key]; exists {
		if marker.CompletedAt != "" {
			return time.Time{}, nil
		}
		return lessonTextTransferDue(marker), nil
	}
	next := previous
	next.MistakeTransfers = maps.Clone(previous.MistakeTransfers)
	if next.MistakeTransfers == nil {
		next.MistakeTransfers = make(map[string]mistakeTransferRecord)
	}
	marker := mistakeTransferRecord{Language: lessonTextTransferLanguage, CorrectedAt: formatDBTime(now)}
	next.MistakeTransfers[key] = marker
	if err := s.saveLessonTextTransferLocked(actor.id, previous, next); err != nil {
		return time.Time{}, err
	}
	return lessonTextTransferDue(marker), nil
}

func (s *sqliteStore) listLessonTextTransferMarkers(id int64) (map[string]mistakeTransferRecord, error) {
	rows, err := s.db.Query(`SELECT review_id,language,corrected_at,completed_at FROM mistake_transfers
		WHERE telegram_id=? AND language=? AND review_id LIKE ? AND completed_at=''`,
		id, lessonTextTransferLanguage, lessonTextTransferPrefix+"%")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := map[string]mistakeTransferRecord{}
	for rows.Next() {
		var key string
		var marker mistakeTransferRecord
		if err := rows.Scan(&key, &marker.Language, &marker.CorrectedAt, &marker.CompletedAt); err != nil {
			return nil, err
		}
		result[key] = marker
	}
	return result, rows.Err()
}

func (s *jsonStore) listLessonTextTransferMarkers(id int64) (map[string]mistakeTransferRecord, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	result := map[string]mistakeTransferRecord{}
	for key, marker := range s.users[id].MistakeTransfers {
		if strings.HasPrefix(key, lessonTextTransferPrefix) && marker.Language == lessonTextTransferLanguage && marker.CompletedAt == "" {
			result[key] = marker
		}
	}
	return result, nil
}

func findLessonTextTransferOrigin(mistakes []mistakeEntry, originID, key string) int {
	for index, entry := range mistakes {
		if entry.Language == "en" && mistakeLearningReviewID(entry) == originID && lessonTextTransferRecordID(entry) == key {
			return index
		}
	}
	return -1
}

func sqliteFindLessonTextTransferOrigin(tx *sql.Tx, id int64, originID, key string) (*mistakeEntry, error) {
	rows, err := tx.Query(`SELECT word,correction,explanation,added_at FROM mistakes WHERE telegram_id=? AND language='en'`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		entry := mistakeEntry{Language: "en"}
		var stamp string
		if err := rows.Scan(&entry.Word, &entry.Correction, &entry.Explanation, &stamp); err != nil {
			return nil, err
		}
		entry.AddedAt = parseDBTime(stamp)
		if !entry.AddedAt.IsZero() && stamp == formatDBTime(entry.AddedAt) &&
			mistakeLearningReviewID(entry) == originID && lessonTextTransferRecordID(entry) == key {
			return &entry, nil
		}
	}
	return nil, rows.Err()
}

func verifyLessonTextTransferAction(actor lessonTextTransferActor, originID string, token lessonTextTransferToken, marker mistakeTransferRecord, language, iface string, now time.Time) bool {
	due := lessonTextTransferDue(marker)
	if due.IsZero() || now.Before(due) || !lessonTextTransferLocale(language, iface) || token.expires <= now.Unix() {
		return false
	}
	expected := lessonTextTransferActionToken(actor, originID, token.claim, iface, marker.CorrectedAt, token.expires)
	return hmac.Equal(token.proof, expected.proof)
}

func lessonTextTransferLegacyActive(mode string) bool {
	return strings.HasPrefix(mode, modeMistakePrefix) || strings.HasPrefix(mode, modeWebMistakePrefix)
}

func lessonTextTransferReplay(marker mistakeTransferRecord, result lessonTextTransferResult) lessonTextTransferResult {
	completed := parseDBTime(marker.CompletedAt)
	if result.Outcome == "accepted" && !completed.IsZero() && !completed.Before(lessonTextTransferDue(marker)) {
		return result // Same signed action and same canonical accepted meaning, no write.
	}
	return lessonTextTransferResult{}
}

func (s *sqliteStore) checkLessonTextTransfer(actor lessonTextTransferActor, originID string, token lessonTextTransferToken, text string, now time.Time) (lessonTextTransferResult, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return lessonTextTransferResult{}, err
	}
	defer tx.Rollback()

	var language, iface, mode string
	err = tx.QueryRow(`SELECT learning_language,interface_language,mode FROM users WHERE telegram_id=?`, actor.id).
		Scan(&language, &iface, &mode)
	if errors.Is(err, sql.ErrNoRows) {
		return lessonTextTransferResult{}, nil
	}
	if err != nil {
		return lessonTextTransferResult{}, err
	}
	key := lessonTextTransferPrefix + token.claim
	marker, err := sqliteLessonTextTransferMarker(tx, actor.id, key)
	if err != nil || !verifyLessonTextTransferAction(actor, originID, token, marker, language, iface, now) {
		return lessonTextTransferResult{}, err
	}
	result := evaluateLessonTextTransfer(iface, text)
	if marker.CompletedAt != "" {
		return lessonTextTransferReplay(marker, result), nil
	}
	if lessonTextTransferLegacyActive(mode) {
		return lessonTextTransferResult{}, nil
	}
	origin, err := sqliteFindLessonTextTransferOrigin(tx, actor.id, originID, key)
	if err != nil || origin == nil {
		return lessonTextTransferResult{}, err // Legacy practice/deletion may already have superseded this version.
	}
	if result.Outcome != "accepted" {
		return result, nil
	}
	deleted, err := tx.Exec(`DELETE FROM mistakes
		WHERE telegram_id=? AND language='en' AND word=? AND correction=? AND added_at=? AND explanation=?`,
		actor.id, origin.Word, origin.Correction, formatDBTime(origin.AddedAt), origin.Explanation)
	if err != nil {
		return lessonTextTransferResult{}, err
	}
	count, err := deleted.RowsAffected()
	if err != nil || count != 1 {
		return lessonTextTransferResult{}, err
	}
	changed, err := tx.Exec(`UPDATE mistake_transfers SET completed_at=?
		WHERE telegram_id=? AND review_id=? AND language=? AND corrected_at=? AND completed_at=''`,
		formatDBTime(now), actor.id, key, lessonTextTransferLanguage, marker.CorrectedAt)
	if err != nil {
		return lessonTextTransferResult{}, err
	}
	count, err = changed.RowsAffected()
	if err != nil || count != 1 {
		return lessonTextTransferResult{}, err
	}
	if err := tx.Commit(); err != nil {
		return lessonTextTransferResult{}, err
	}
	return result, nil
}

func (s *jsonStore) checkLessonTextTransfer(actor lessonTextTransferActor, originID string, token lessonTextTransferToken, text string, now time.Time) (lessonTextTransferResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	previous := s.users[actor.id]
	key := lessonTextTransferPrefix + token.claim
	marker := previous.MistakeTransfers[key]
	if !verifyLessonTextTransferAction(actor, originID, token, marker, previous.LearningLanguage, previous.InterfaceLanguage, now) {
		return lessonTextTransferResult{}, nil
	}
	result := evaluateLessonTextTransfer(previous.InterfaceLanguage, text)
	if marker.CompletedAt != "" {
		return lessonTextTransferReplay(marker, result), nil
	}
	if lessonTextTransferLegacyActive(previous.Mode) {
		return lessonTextTransferResult{}, nil
	}
	index := findLessonTextTransferOrigin(previous.Mistakes, originID, key)
	if index < 0 {
		return lessonTextTransferResult{}, nil
	}
	if result.Outcome != "accepted" {
		return result, nil
	}
	next := previous
	next.Mistakes = append(append([]mistakeEntry(nil), previous.Mistakes[:index]...), previous.Mistakes[index+1:]...)
	next.MistakeTransfers = maps.Clone(previous.MistakeTransfers)
	marker.CompletedAt = formatDBTime(now)
	next.MistakeTransfers[key] = marker
	if err := s.saveLessonTextTransferLocked(actor.id, previous, next); err != nil {
		return lessonTextTransferResult{}, err
	}
	return result, nil
}

func (s *jsonStore) saveLessonTextTransferLocked(id int64, previous, next userState) error {
	s.users[id] = next
	if err := s.saveOrdinaryLessonUsersLocked(); err != nil {
		s.users[id] = previous
		return err
	}
	return nil
}

// Consumed exact versions stay consumed when the experiment is later disabled.
// Compare the version, not just the visible error/correction pair or old ID.
func lessonTextTransferPotentialOrigin(entry mistakeEntry) bool {
	if normalizeLearningLanguage(entry.Language) != "en" || entry.AddedAt.IsZero() {
		return false
	}
	switch normalizeOrdinaryLessonRetrySentence(entry.Word) {
	case "goed":
		return normalizeOrdinaryLessonRetrySentence(entry.Correction) == "went"
	case "i goed home yesterday":
		return normalizeOrdinaryLessonRetrySentence(entry.Correction) == "i went home yesterday"
	default:
		return false
	}
}

func lessonTextTransferCompletedMarker(marker mistakeTransferRecord) bool {
	due := lessonTextTransferDue(marker)
	completed := parseDBTime(marker.CompletedAt)
	return !due.IsZero() && !completed.IsZero() && !completed.Before(due)
}

func sqliteLessonTextTransferConsumed(q lessonTextTransferRowReader, id int64, entry mistakeEntry) (bool, error) {
	if !lessonTextTransferPotentialOrigin(entry) {
		return false, nil
	}
	marker, err := sqliteLessonTextTransferMarker(q, id, lessonTextTransferRecordID(entry))
	return lessonTextTransferCompletedMarker(marker), err
}

func jsonLessonTextTransferConsumed(markers map[string]mistakeTransferRecord, entry mistakeEntry) bool {
	return len(markers) != 0 && lessonTextTransferPotentialOrigin(entry) &&
		lessonTextTransferCompletedMarker(markers[lessonTextTransferRecordID(entry)])
}

func protectSQLiteLessonTextTransferSnapshot(tx *sql.Tx, id int64, snapshot []mistakeEntry) ([]mistakeEntry, error) {
	var protected []mistakeEntry
	for index, entry := range snapshot {
		consumed, err := sqliteLessonTextTransferConsumed(tx, id, entry)
		if err != nil {
			return nil, err
		}
		if !consumed {
			if protected != nil {
				protected = append(protected, entry)
			}
			continue
		}
		if protected == nil {
			protected = make([]mistakeEntry, 0, len(snapshot))
			protected = append(protected, snapshot[:index]...)
		}
		// A whole-snapshot writer has the consumed item, so it did not
		// explicitly delete this pair. Preserve any new version now stored
		// for that pair instead of restoring the stale one or deleting both.
		replacement := mistakeEntry{Language: "en", Word: entry.Word, Correction: entry.Correction}
		var stamp string
		err = tx.QueryRow(`SELECT explanation,added_at FROM mistakes
			WHERE telegram_id=? AND language='en' AND word=? AND correction=?`, id, entry.Word, entry.Correction).
			Scan(&replacement.Explanation, &stamp)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return nil, err
		}
		replacement.AddedAt = parseDBTime(stamp)
		replacedConsumed, err := sqliteLessonTextTransferConsumed(tx, id, replacement)
		if err != nil {
			return nil, err
		}
		if !replacedConsumed {
			protected = append(protected, replacement)
		}
	}
	if protected == nil {
		return snapshot, nil
	}
	return protected, nil
}
