package main

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

func TestWebDeleteAccount(t *testing.T) {
	store, err := newSQLiteStore(filepath.Join(t.TempDir(), "users.sqlite"), "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { store.db.Close(); store.aiTutorDB.Close() })
	const userID = int64(123)
	const password = "test-password-123"
	hash, err := hashWebPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	create := func(id int64, login string) {
		t.Helper()
		if _, err := store.createWebAccount(id, login, hash); err != nil {
			t.Fatal(err)
		}
		if _, err := store.getOrCreateUser(id, login); err != nil {
			t.Fatal(err)
		}
		if _, err := store.db.Exec(`INSERT INTO offline_review_attempts VALUES (?, 'attempt', 'card', 1)`, id); err != nil {
			t.Fatal(err)
		}
		if _, err := store.db.Exec(`INSERT INTO premium_transfer_outcomes VALUES (?,1,0,0,0,0)`, id); err != nil {
			t.Fatal(err)
		}
		if _, err := store.db.Exec(`INSERT INTO habit_days (telegram_id, habit_date, updated_at) VALUES (?, '2026-12-03', '')`, id); err != nil {
			t.Fatal(err)
		}
	}
	create(userID, "delete_me")
	create(456, "keep_me")
	// Existing accounts retain pre-upgrade session signatures until deletion.
	if _, err := store.db.Exec(`UPDATE web_accounts SET session_nonce = '' WHERE user_id = ?`, userID); err != nil {
		t.Fatal(err)
	}
	cfg := config{WebAPISessionSecret: "test-session-secret"}
	api := newWebAPI(cfg, &bot{cfg: cfg, store: store})
	recorder := httptest.NewRecorder()
	api.setSessionCookie(recorder, userID)
	cookie := recorder.Result().Cookies()[0]
	remove := func(session *http.Cookie, password string, want int) {
		t.Helper()
		body, status := requestRaw(t, api, session, http.MethodPost, "/api/auth/delete-account", map[string]any{"current_password": password})
		if status != want {
			t.Fatalf("delete returned %d, want %d: %s", status, want, body)
		}
	}
	remove(nil, password, http.StatusUnauthorized)
	remove(cookie, "wrong-password", http.StatusForbidden)
	if _, err := store.db.Exec(`CREATE TRIGGER reject_account_delete BEFORE DELETE ON users BEGIN SELECT RAISE(ABORT, 'test rollback'); END`); err != nil {
		t.Fatal(err)
	}
	remove(cookie, password, http.StatusInternalServerError)
	assertRows := func(table, column string, id int64, want int) {
		t.Helper()
		var count int
		if err := store.db.QueryRow("SELECT count(*) FROM "+table+" WHERE "+column+" = ?", id).Scan(&count); err != nil || count != want {
			t.Fatalf("%s rows for %d: got %d, want %d, err %v", table, id, count, want, err)
		}
	}
	assertRows("habit_days", "telegram_id", userID, 1)
	assertRows("premium_transfer_outcomes", "telegram_id", userID, 1)
	assertRows("offline_review_attempts", "telegram_id", userID, 1)
	assertRows("web_accounts", "user_id", userID, 1)
	if _, err := store.db.Exec(`DROP TRIGGER reject_account_delete`); err != nil {
		t.Fatal(err)
	}
	remove(cookie, password, http.StatusOK)
	assertRows("habit_days", "telegram_id", userID, 0)
	assertRows("premium_transfer_outcomes", "telegram_id", userID, 0)
	assertRows("offline_review_attempts", "telegram_id", userID, 0)
	assertRows("users", "telegram_id", userID, 0)
	assertRows("web_accounts", "user_id", userID, 0)
	assertRows("habit_days", "telegram_id", 456, 1)
	assertRows("premium_transfer_outcomes", "telegram_id", 456, 1)
	assertRows("offline_review_attempts", "telegram_id", 456, 1)
	create(userID, "delete_me")
	remove(cookie, password, http.StatusUnauthorized)
	assertRows("web_accounts", "user_id", userID, 1)
}
