package main

import (
	"context"
	"log"
	"net/http"
	"regexp"
	"slices"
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
		ID        string `json:"id"`
		AttemptID string `json:"attempt_id"`
		Stage     string `json:"stage"`
		Format    string `json:"format"`
		ElapsedMS int    `json:"elapsed_ms"`
	}
	if !decodeJSONRequest(w, r, &input) {
		return
	}
	stages := []string{"today_opened", "lesson_started", "answer_submitted", "answer_checked", "retry_submitted", "review_due", "transfer_completed", "premium_transfer_shown", "premium_transfer_clicked"}
	formats := []string{"", "text", "voice"}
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
	_, err = storage.db.ExecContext(r.Context(), `INSERT INTO learning_events
		(telegram_id,event_id,attempt_id,stage,format,elapsed_ms,created_at) VALUES (?,?,?,?,?,?,?)
		ON CONFLICT(telegram_id,event_id) DO NOTHING`, user.TelegramID, input.ID, input.AttemptID, input.Stage, input.Format, input.ElapsedMS, formatDBTime(time.Now()))
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "Could not store learning event.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"stored": true})
}
