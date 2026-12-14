package main

import (
	"context"
	"log"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

func recordTutorLearningEvent(ctx context.Context, storage store, session aiTutorSessionRecord, stage, step, format string, now time.Time) {
	db, ok := storage.(*sqliteStore)
	if !ok {
		return
	}
	surface := "web"
	if session.Surface == "telegram" {
		surface = "telegram"
	}
	_, err := db.db.ExecContext(ctx, `INSERT INTO learning_events
		(telegram_id,event_id,attempt_id,stage,format,elapsed_ms,created_at,surface)
		VALUES (?,?,?,?,?,0,?,?) ON CONFLICT(telegram_id,event_id) DO NOTHING`,
		session.TelegramID, "tutor:"+session.ID+":"+stage+":"+step, session.ID, stage, format, formatDBTime(now), surface)
	if err != nil {
		log.Printf("Could not record AI Tutor learning event: %v", err)
	}
}

var learningEventID = regexp.MustCompile(`^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$`)

func (api *webAPI) handleLearningEvent(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodPost) {
		return
	}
	user, err := api.currentUser(w, r)
	if err != nil {
		api.writeCurrentUserError(w, err)
		return
	}
	var input struct {
		Owner     string `json:"owner"`
		ID        string `json:"id"`
		AttemptID string `json:"attempt_id"`
		Stage     string `json:"stage"`
		Format    string `json:"format"`
		ElapsedMS int    `json:"elapsed_ms"`
	}
	if !decodeJSONRequest(w, r, &input) {
		return
	}
	stages := []string{"today_opened", "lesson_started", "answer_submitted", "answer_checked", "retry_submitted", "review_due", "transfer_completed", "premium_transfer_shown", "premium_transfer_clicked", "travel_started", "travel_completed", "travel_review", "travel_scene", "roleplay_selected"}
	formats := []string{"", "text", "voice"}
	if input.Stage == "roleplay_selected" {
		formats = []string{"restaurant", "work", "travel", "exam", "small-talk", "hotel", "shopping", "doctor", "job-interview", "bank"}
	}
	if strings.HasPrefix(input.Stage, "travel_") && input.AttemptID == "" {
		writeAPIError(w, 400, "Missing route attempt.")
		return
	}
	if !learningEventID.MatchString(input.ID) || (input.AttemptID != "" && !learningEventID.MatchString(input.AttemptID)) || !slices.Contains(stages, input.Stage) ||
		!slices.Contains(formats, input.Format) || input.ElapsedMS < 0 || input.ElapsedMS > 86400000 {
		writeAPIError(w, http.StatusBadRequest, "Invalid learning event.")
		return
	}
	storage, ok := api.bot.store.(*sqliteStore)
	if !ok {
		writeJSON(w, http.StatusOK, map[string]bool{"stored": false})
		return
	}
	surface := "web"
	if r.URL.Path == "/api/android/travel-events" || r.URL.Path == "/api/android/lesson-events" {
		var valid bool
		if r.URL.Path == "/api/android/lesson-events" {
			start := input.Stage == "lesson_started" && input.Format == ""
			checked := input.Stage == "answer_checked" && (input.Format == "text" || input.Format == "voice")
			valid = input.AttemptID != "" && (start || checked)
		} else {
			trip := strings.HasPrefix(input.Stage, "travel_") && input.Format == ""
			catalog := input.Stage == "roleplay_selected" && input.AttemptID == ""
			valid = trip || catalog
		}
		if !valid || input.ElapsedMS != 0 {
			writeAPIError(w, 400, "Invalid Android event.")
			return
		}
		account, found, err := storage.getWebAccountByUserID(user.TelegramID)
		if err != nil || !found {
			writeAPIError(w, 503, "Account unavailable.")
			return
		}
		owner := account.Login
		if !account.PasswordSet {
			owner = strconv.FormatInt(user.TelegramID, 10)
		}
		if input.Owner == "" || input.Owner != owner {
			writeAPIError(w, 409, "Account changed.")
			return
		}
		surface = "android"
	}
	if input.Stage == "premium_transfer_shown" || input.Stage == "premium_transfer_clicked" {
		now := time.Now().UTC()
		if !api.cfg.PremiumTransferExperiment || user.isPremium(now) {
			writeJSON(w, http.StatusOK, map[string]bool{"stored": false})
			return
		}
		// Only server enrollment determines eligibility. Ignore client IDs and timing.
		result, err := storage.db.ExecContext(r.Context(), `INSERT INTO learning_events
			(telegram_id,event_id,stage,format,elapsed_ms,created_at)
			SELECT telegram_id,?2 || '-v1',?2,'',0,?3 FROM learning_events
			WHERE telegram_id=?1 AND event_id='premium-transfer-v1' AND stage='premium_transfer_offer'
			AND julianday(?3)>=julianday(created_at) AND julianday(?3)<julianday(created_at)+7
			ON CONFLICT(telegram_id,event_id) DO NOTHING`, user.TelegramID, input.Stage, formatDBTime(now))
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "Could not store offer event.")
			return
		}
		n, _ := result.RowsAffected()
		writeJSON(w, http.StatusOK, map[string]bool{"stored": n > 0})
		return
	}
	// Record eligibility at event time, so later language changes do not rewrite the cohort.
	pilot := normalizeLearningLanguage(user.LearningLanguage) == "en" && normalizeInterfaceLanguage(user.InterfaceLanguage) == "ru"
	_, err = storage.db.ExecContext(r.Context(), `INSERT INTO learning_events
		(telegram_id,event_id,attempt_id,stage,format,elapsed_ms,created_at,travel_pilot,surface) VALUES (?,?,?,?,?,?,?,?,?)
		ON CONFLICT(telegram_id,event_id) DO NOTHING`, user.TelegramID, input.ID, input.AttemptID, input.Stage, input.Format, input.ElapsedMS, formatDBTime(time.Now()), pilot, surface)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "Could not store learning event.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"stored": true})
}
