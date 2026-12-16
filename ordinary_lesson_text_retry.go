package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"
)

const ordinaryLessonTextRetryRule = "en-a2-go-past-v1"

type ordinaryLessonTextRetrySource struct {
	ordinaryLessonReceipt
	lessonCount int
}

type ordinaryLessonTextRetryReader interface {
	readOrdinaryLessonTextRetry(id int64, attempt string, now time.Time) (*ordinaryLessonTextRetrySource, error)
}

// Read receipt and current learner context together; grading must not normalize,
// create, or write the profile (including the JSON store's last-updated time).
func (s *sqliteStore) readOrdinaryLessonTextRetry(id int64, attempt string, now time.Time) (*ordinaryLessonTextRetrySource, error) {
	return readSQLiteOrdinaryLessonTextRetry(s.db, id, attempt, now)
}

func readSQLiteOrdinaryLessonTextRetry(q lessonTextTransferRowReader, id int64, attempt string, now time.Time) (*ordinaryLessonTextRetrySource, error) {
	source := &ordinaryLessonTextRetrySource{ordinaryLessonReceipt: ordinaryLessonReceipt{AttemptID: attempt}}
	err := q.QueryRow(`SELECT r.learning_language,r.interface_language,r.fingerprint,r.result_json,r.expires_at,u.lesson_count
		FROM ordinary_lesson_receipts AS r JOIN users AS u ON u.telegram_id=r.telegram_id
		WHERE r.telegram_id=? AND r.attempt_id=? AND r.expires_at>?
		AND r.learning_language=u.learning_language AND r.interface_language=u.interface_language
		AND u.lesson_attempt_id='' AND trim(u.last_lesson_prompt)=''`, id, attempt, now.Unix()).
		Scan(&source.Language, &source.Interface, &source.Fingerprint, &source.Result, &source.ExpiresAt, &source.lessonCount)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return source, nil
}

func (s *jsonStore) readOrdinaryLessonTextRetry(id int64, attempt string, now time.Time) (*ordinaryLessonTextRetrySource, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	return ordinaryLessonTextRetryFromUser(s.users[id], attempt, now), nil
}

func ordinaryLessonTextRetryFromUser(user userState, attempt string, now time.Time) *ordinaryLessonTextRetrySource {
	receipt := user.LastLessonReceipt
	if receipt == nil || receipt.AttemptID != attempt || receipt.ExpiresAt <= now.Unix() ||
		receipt.Language != user.LearningLanguage || receipt.Interface != user.InterfaceLanguage ||
		user.LastLessonAttemptID != "" || strings.TrimSpace(user.LastLessonPrompt) != "" {
		return nil
	}
	// A later update can replace the immutable receipt; do not give callers a
	// slice alias into the stored result while they decode it outside the lock.
	copy := *receipt
	copy.Result = append(json.RawMessage(nil), receipt.Result...)
	return &ordinaryLessonTextRetrySource{ordinaryLessonReceipt: copy, lessonCount: user.LessonCount}
}

type ordinaryLessonTextRetryChallenge struct {
	ID        string    `json:"challenge_id"`
	Attempt   string    `json:"source_lesson_attempt_id"`
	ExpiresAt time.Time `json:"expires_at"`
	Level     string    `json:"level"`
	Prompt    string    `json:"instruction"`
}

func normalizeOrdinaryLessonRetrySentence(text string) string {
	return strings.Join(strings.Fields(strings.ToLower(strings.TrimSuffix(strings.TrimSpace(text), "."))), " ")
}

// Deliberately only one vetted A2 case. A model answer, an unrelated span,
// or a second correction must not create a challenge for this pattern.
func supportsOrdinaryLessonTextRetry(result ordinaryLessonFeedback) bool {
	if result.FromVoice || len(result.Mistakes) != 1 ||
		normalizeOrdinaryLessonRetrySentence(result.Transcript) != "i goed home yesterday" {
		return false
	}
	entry := result.Mistakes[0]
	switch normalizeOrdinaryLessonRetrySentence(entry.Word) {
	case "goed":
		return normalizeOrdinaryLessonRetrySentence(entry.Correction) == "went"
	case "i goed home yesterday":
		return normalizeOrdinaryLessonRetrySentence(entry.Correction) == "i went home yesterday"
	default:
		return false
	}
}

func (source *ordinaryLessonTextRetrySource) supported() bool {
	_, ok := source.retryCorrection()
	return ok
}

func (source *ordinaryLessonTextRetrySource) retryCorrection() (mistakeEntry, bool) {
	if source == nil || source.Language != "en" || (source.Interface != "ru" && source.Interface != "en") ||
		len(source.Result) > ordinaryLessonReceiptLimit || len(source.Fingerprint) != 2*sha256.Size {
		return mistakeEntry{}, false
	}
	var result ordinaryLessonFeedback
	if json.Unmarshal(source.Result, &result) != nil || !supportsOrdinaryLessonTextRetry(result) {
		return mistakeEntry{}, false
	}
	entry := result.Mistakes[0]
	entry.Language = source.Language
	return entry, true
}

// The verified credential binds its auth generation, not a particular device
// or login that reuses the same cookie. Clients must clear ephemeral state
// across their own auth transitions; this does not rotate credentials.
func (source *ordinaryLessonTextRetrySource) proof(secret []byte, id int64, credential string) []byte {
	mac := hmac.New(sha256.New, secret)
	fmt.Fprintf(mac, "ordinary-lesson-text-retry-v1\x00%s\x00%d\x00%s\x00%s\x00%s\x00%s\x00%d\x00%d\x00%s",
		ordinaryLessonTextRetryRule, id, credential, source.AttemptID, source.Language, source.Interface,
		source.ExpiresAt, source.lessonCount, source.Fingerprint)
	return mac.Sum(nil)
}

func (api *webAPI) readOrdinaryLessonTextRetry(id int64, attempt string) (*ordinaryLessonTextRetrySource, error) {
	reader, ok := api.bot.store.(ordinaryLessonTextRetryReader)
	if !ok {
		return nil, nil
	}
	return reader.readOrdinaryLessonTextRetry(id, attempt, time.Now().UTC())
}

func (api *webAPI) offerOrdinaryLessonTextRetry(r *http.Request, user userState, attempt string, result ordinaryLessonFeedback) *ordinaryLessonTextRetryChallenge {
	if !validOrdinaryLessonAttemptID(attempt) || !supportsOrdinaryLessonTextRetry(result) || len(api.sessionSecret) == 0 {
		return nil
	}
	cookie, err := r.Cookie(webSessionCookieName)
	if err != nil {
		return nil
	}
	// These callers have already authenticated the exact request and actor.
	// If this optional read fails, never fail an already committed lesson.
	source, err := api.readOrdinaryLessonTextRetry(user.TelegramID, attempt)
	if err != nil || !source.supported() {
		return nil
	}
	prompt := "Rewrite the sentence in the past tense. Keep the original meaning."
	if source.Interface == "ru" {
		prompt = "Перепишите предложение в прошедшем времени, сохранив его смысл."
	}
	return &ordinaryLessonTextRetryChallenge{
		ID:      hex.EncodeToString(source.proof(api.sessionSecret, user.TelegramID, cookie.Value)),
		Attempt: attempt, ExpiresAt: time.Unix(source.ExpiresAt, 0).UTC(), Level: "A2", Prompt: prompt,
	}
}

func (api *webAPI) handleOrdinaryLessonTextRetry(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !allowMethod(w, r, http.MethodPost) {
		return
	}
	id, ok := api.sessionUserID(r)
	if !ok {
		api.writeCurrentUserError(w, errWebAuthRequired)
		return
	}
	cookie, err := r.Cookie(webSessionCookieName)
	if err != nil || len(api.sessionSecret) == 0 {
		api.writeCurrentUserError(w, errWebAuthRequired)
		return
	}

	var req struct {
		Attempt   string `json:"source_lesson_attempt_id"`
		Challenge string `json:"challenge_id"`
		Text      string `json:"text"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	defer r.Body.Close()
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if decoder.Decode(&req) != nil || decoder.Decode(new(any)) != io.EOF ||
		!validOrdinaryLessonAttemptID(req.Attempt) || len(req.Challenge) != sha256.Size*2 ||
		strings.TrimSpace(req.Text) == "" || utf8.RuneCountInString(req.Text) > 200 {
		writeAPIErrorCode(w, http.StatusBadRequest, "invalid_text_retry", "Invalid text retry request.")
		return
	}
	proof, err := hex.DecodeString(req.Challenge)
	if err != nil {
		writeAPIErrorCode(w, http.StatusBadRequest, "invalid_text_retry", "Invalid text retry request.")
		return
	}
	source, err := api.readOrdinaryLessonTextRetry(id, req.Attempt)
	if err != nil {
		writeAPIErrorCode(w, http.StatusServiceUnavailable, "text_retry_busy", "Text practice is temporarily unavailable.")
		return
	}
	if !source.supported() || !hmac.Equal(proof, source.proof(api.sessionSecret, id, cookie.Value)) {
		// Identical response for stale, nonexistent, foreign, or wrong correction.
		writeAPIErrorCode(w, http.StatusConflict, "text_retry_unavailable", "This text practice is no longer available.")
		return
	}
	outcome, feedback := evaluateOrdinaryLessonTextRetry(source.Interface, req.Text)
	payload := map[string]any{"outcome": outcome, "feedback": feedback}
	if outcome == "accepted" {
		if enrollment := api.offerLessonTextTransferEnrollment(r, id, source); enrollment != nil {
			payload["transfer_enrollment"] = enrollment
		}
	}
	writeJSON(w, http.StatusOK, payload)
}

func evaluateOrdinaryLessonTextRetry(locale, answer string) (string, string) {
	switch normalizeOrdinaryLessonRetrySentence(answer) {
	case "i went home yesterday", "yesterday, i went home", "yesterday i went home":
		if locale == "ru" {
			return "accepted", "Вы использовали went — прошедшую форму go — и сохранили смысл предложения."
		}
		return "accepted", "You used went, the past form of go, and kept the original meaning."
	default:
		if locale == "ru" {
			return "not_checked", "Эта тренировка проверяет только несколько вариантов. Сравните ваш ответ с образцом: I went home yesterday."
		}
		return "not_checked", "This practice checks only a few versions. Compare your answer with the example: I went home yesterday."
	}
}
