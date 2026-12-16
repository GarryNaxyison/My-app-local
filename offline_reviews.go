package main

import (
	"context"
	"maps"
	"net/http"
	"regexp"
	"strconv"
	"strings"
)

func (s *sqliteStore) syncOfflineReviews(userID int64, ids []string) (int, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	count := 0
	for _, id := range ids {
		result, err := tx.Exec(`INSERT INTO offline_reviews (telegram_id, card_id)
			VALUES (?, ?) ON CONFLICT (telegram_id, card_id) DO NOTHING`, userID, id)
		if err != nil {
			return 0, err
		}
		added, err := result.RowsAffected()
		if err != nil {
			return 0, err
		}
		count += int(added)
	}
	return count, tx.Commit()
}

func (s *jsonStore) syncOfflineReviews(userID int64, ids []string) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	previous := s.users[userID]
	user := previous
	user.OfflineReviewed = maps.Clone(previous.OfflineReviewed)
	if user.OfflineReviewed == nil {
		user.OfflineReviewed = make(map[string]bool)
	}
	count := 0
	for _, id := range ids {
		if !user.OfflineReviewed[id] {
			user.OfflineReviewed[id] = true
			count++
		}
	}
	if count == 0 {
		return 0, nil
	}
	s.users[userID] = user
	if err := s.saveLocked(); err != nil {
		s.users[userID] = previous
		return 0, err
	}
	return count, nil
}

type offlineReviewAttempt struct {
	ID         string `json:"id"`
	CardID     string `json:"card_id"`
	Remembered *bool  `json:"remembered"`
}

var offlineCardDigest = regexp.MustCompile(`^[a-f0-9]{64}$`)

func (s *sqliteStore) saveOfflineAttempts(ctx context.Context, userID int64, attempts []offlineReviewAttempt) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, a := range attempts {
		result, err := tx.ExecContext(ctx, `INSERT INTO offline_review_attempts(telegram_id,attempt_id,card_id,remembered)
            VALUES(?,?,?,?) ON CONFLICT(telegram_id,attempt_id) DO NOTHING`, userID, a.ID, a.CardID, *a.Remembered)
		if err != nil {
			return err
		}
		added, err := result.RowsAffected()
		if err != nil {
			return err
		}
		if added > 0 && *a.Remembered {
			if _, err := tx.ExecContext(ctx, `INSERT INTO offline_reviews(telegram_id,card_id)
				VALUES (?,?) ON CONFLICT(telegram_id,card_id) DO NOTHING`, userID, a.CardID); err != nil {
				return err
			}
		}
	}
	return tx.Commit()
}

func (api *webAPI) handleOfflineReviewSync(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodPost) {
		return
	}
	user, err := api.currentUser(w, r)
	if err != nil {
		api.writeCurrentUserError(w, err)
		return
	}
	var req struct {
		CardIDs  []string               `json:"card_ids"`
		Owner    string                 `json:"owner"`
		Attempts []offlineReviewAttempt `json:"attempts"`
	}
	if !decodeJSONRequest(w, r, &req) {
		return
	}
	if req.Owner != "" || req.Attempts != nil {
		s, ok := api.bot.store.(*sqliteStore)
		if !ok {
			writeAPIError(w, 503, "Offline sync unavailable.")
			return
		}
		account, found, err := s.getWebAccountByUserID(user.TelegramID)
		if err != nil || !found {
			writeAPIError(w, 503, "Offline sync unavailable.")
			return
		}
		owner := account.Login
		if !account.PasswordSet {
			owner = strconv.FormatInt(user.TelegramID, 10)
		}
		if req.Owner == "" || req.Owner != owner {
			writeAPIError(w, 409, "Offline account changed.")
			return
		}
		if req.Attempts != nil {
			if len(req.Attempts) > 100 || len(req.CardIDs) != 0 {
				writeAPIError(w, 400, "Invalid attempt batch.")
				return
			}
			for _, a := range req.Attempts {
				if !learningEventID.MatchString(a.ID) || !offlineCardDigest.MatchString(a.CardID) || a.Remembered == nil {
					writeAPIError(w, 400, "Invalid offline attempt.")
					return
				}
			}
			if err := s.saveOfflineAttempts(r.Context(), user.TelegramID, req.Attempts); err != nil {
				writeAPIError(w, 500, "Could not sync attempts.")
				return
			}
			writeJSON(w, 200, map[string]int{"accepted": len(req.Attempts)})
			return
		}
	}
	if len(req.CardIDs) > 100 {
		writeAPIError(w, http.StatusBadRequest, "Too many cards.")
		return
	}
	for _, id := range req.CardIDs {
		if strings.TrimSpace(id) == "" || len(id) > 4096 || isInternalLessonTextTransferID(strings.TrimSpace(id)) {
			writeAPIError(w, http.StatusBadRequest, "Invalid card ID.")
			return
		}
	}
	count, err := api.bot.store.syncOfflineReviews(user.TelegramID, req.CardIDs)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "Could not sync reviews.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]int{"synced": count})
}
