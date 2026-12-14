package main

import (
	"context"
	"log"
	"net/http"
	"strconv"
	"time"
)

func (api *webAPI) handleAuthDeleteAccount(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodPost) {
		return
	}
	id, authenticated := api.sessionUserID(r)
	if !authenticated {
		api.writeCurrentUserError(w, errWebAuthRequired)
		return
	}
	store, ok := api.bot.store.(*sqliteStore)
	if !ok {
		api.writeCurrentUserError(w, errWebAccountUnavailable)
		return
	}
	if !api.allowRate(r, "auth-delete-account:"+strconv.FormatInt(id, 10), 6, 10*time.Minute) {
		writeAPIError(w, http.StatusTooManyRequests, "Слишком много попыток. Попробуйте позже.")
		return
	}
	var req struct {
		CurrentPassword string `json:"current_password"`
	}
	if !decodeJSONRequest(w, r, &req) {
		return
	}
	account, hash, found, err := store.getWebAccount(`WHERE user_id = ?`, id)
	if err == nil && (!found || !verifyWebPassword(req.CurrentPassword, hash)) {
		writeAPIError(w, http.StatusForbidden, "Неверный текущий пароль")
		return
	}
	var removed bool
	if err == nil {
		removed, err = store.deleteWebAccount(r.Context(), account, hash)
	}
	if err != nil {
		log.Printf("could not delete account: %v", err)
		writeAPIError(w, http.StatusInternalServerError, "Не удалось удалить аккаунт. Попробуйте позже.")
		return
	}
	if !removed {
		api.writeCurrentUserError(w, errWebAuthRequired)
		return
	}
	api.bot.webAuth.removeAccountRequests(id)
	api.clearSessionCookie(w)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *sqliteStore) deleteWebAccount(ctx context.Context, account webAccount, hash string) (bool, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	id := account.UserID
	result, err := tx.ExecContext(ctx, `DELETE FROM web_accounts WHERE user_id = ? AND password_hash = ? AND session_nonce = ?`, id, hash, account.SessionNonce)
	if err != nil {
		return false, err
	}
	if count, err := result.RowsAffected(); err != nil || count != 1 {
		return false, err
	}
	for _, stmt := range []string{
		`DELETE FROM ai_tutor_answers WHERE session_id IN (SELECT id FROM ai_tutor_sessions WHERE telegram_id = ?)`,
		`DELETE FROM ai_tutor_quality_checks WHERE session_id IN (SELECT id FROM ai_tutor_sessions WHERE telegram_id = ?)`,
		`DELETE FROM ai_tutor_word_report_admin_messages WHERE report_id IN (SELECT id FROM ai_tutor_word_reports WHERE telegram_id = ?)`,
		`DELETE FROM ai_tutor_word_reports WHERE telegram_id = ?`,
		`DELETE FROM ai_tutor_reviews WHERE telegram_id = ?`,
		`DELETE FROM ai_tutor_sessions WHERE telegram_id = ?`,
		`DELETE FROM mistakes WHERE telegram_id = ?`,
		`DELETE FROM mistake_transfers WHERE telegram_id = ?`,
		`DELETE FROM offline_reviews WHERE telegram_id = ?`,
		`DELETE FROM offline_review_attempts WHERE telegram_id = ?`,
		`DELETE FROM premium_transfer_outcomes WHERE telegram_id = ?`,
		`DELETE FROM learning_events WHERE telegram_id = ?`,
		`DELETE FROM context_game_completions WHERE telegram_id = ?`,
		`DELETE FROM context_game_lessons WHERE owner_id = ?`,
		`DELETE FROM learned_words WHERE telegram_id = ?`,
		`DELETE FROM phrasebook_entries WHERE telegram_id = ?`,
		`DELETE FROM daily_bonus_claims WHERE telegram_id = ?`,
		`DELETE FROM habit_days WHERE telegram_id = ?`,
		`DELETE FROM navigation_layouts WHERE telegram_id = ?`,
		`DELETE FROM tutor_user_lessons WHERE telegram_id = ?`,
		`UPDATE users SET invited_by = 0 WHERE invited_by = ?`,
		`UPDATE referral_purchase_rewards SET buyer_id = 0 WHERE buyer_id = ?`,
		`UPDATE referral_purchase_rewards SET direct_inviter_id = 0 WHERE direct_inviter_id = ?`,
		`UPDATE referral_purchase_rewards SET indirect_inviter_id = 0 WHERE indirect_inviter_id = ?`,
		`DELETE FROM users WHERE telegram_id = ?`,
	} {
		if _, err := tx.ExecContext(ctx, stmt, id); err != nil {
			return false, err
		}
	}
	if err := tx.Commit(); err != nil {
		return false, err
	}
	return true, nil
}
