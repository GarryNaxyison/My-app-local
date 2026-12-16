package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

func submitOrdinaryLessonFixture(api *webAPI, cookie *http.Cookie, contentType, attempt string, body io.Reader) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, "/api/lesson/answer", body)
	req.Header.Set("Content-Type", contentType)
	if attempt != "" {
		req.Header.Set(ordinaryLessonAttemptHeader, attempt)
	}
	req.AddCookie(cookie)
	rec := httptest.NewRecorder()
	api.handleLessonAnswer(rec, req)
	return rec
}

func TestOrdinaryLessonLostResponseReturnsStoredFeedback(t *testing.T) {
	api, s, cookie := newTestWebAPI(t)
	gradeCalls := 0
	api.bot.openrouter = newOpenRouterClient("synthetic-fixture", "test", "http://localhost", "test", &http.Client{
		Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
			gradeCalls++
			result := "Stored feedback.\n" + mistakesSentinel + "\n[]"
			return &http.Response{StatusCode: 200, Header: make(http.Header),
				Body: io.NopCloser(strings.NewReader(`{"choices":[{"message":{"content":` + strconv.Quote(result) + `}}]}`))}, nil
		}),
	})
	if err := s.saveLesson(-42, "Synthetic task"); err != nil {
		t.Fatal(err)
	}
	start := requestJSON(t, api, cookie, http.MethodPost, "/api/lesson/start", nil)
	id, _ := start["lesson_attempt_id"].(string)
	if !validOrdinaryLessonAttemptID(id) {
		t.Fatalf("missing active attempt on resume: %#v", start)
	}
	session := requestJSON(t, api, cookie, http.MethodGet, "/api/session", nil)
	if session["user"].(map[string]any)["active_lesson_attempt_id"] != id {
		t.Fatal("session and start did not expose the same active attempt")
	}
	const body = `{"text":"An example."}`
	const jsonType = "application/json"
	// The client loses this response and sends precisely the same submission.
	lost := submitOrdinaryLessonFixture(api, cookie, jsonType, id, strings.NewReader(body))
	if lost.Code != 200 {
		t.Fatalf("initial status %d body %s", lost.Code, lost.Body)
	}
	replay := submitOrdinaryLessonFixture(api, cookie, jsonType, id, strings.NewReader(body))
	var result map[string]any
	if replay.Code != 200 || json.Unmarshal(replay.Body.Bytes(), &result) != nil ||
		result["feedback"] != "Stored feedback." || result["transcript"] != "An example." || result["replayed"] != true {
		t.Fatalf("receipt lost the feedback: %d %s", replay.Code, replay.Body)
	}
	legacy := submitOrdinaryLessonFixture(api, cookie, jsonType, "", strings.NewReader(body))
	if legacy.Code != 409 {
		t.Fatalf("legacy replay should remain a conflict, got %d", legacy.Code)
	}
	if err := s.saveLesson(-42, "Synthetic task"); err != nil {
		t.Fatal(err)
	}
	altered := submitOrdinaryLessonFixture(api, cookie, jsonType, id, strings.NewReader(`{"text":"A different answer."}`))
	if altered.Code != 409 {
		t.Fatalf("different answer used a receipt: %d", altered.Code)
	}
	user, err := s.getOrCreateUser(-42, "tester")
	if err != nil || user.LastLessonAttemptID == id || user.LastLessonPrompt != "Synthetic task" ||
		user.LessonCount != 1 || user.XP != 20 || gradeCalls != 1 {
		t.Fatalf("a replay changed the new exercise or rewards (calls=%d): %v", gradeCalls, err)
	}
	if err := s.setLearningLanguage(-42, "de"); err != nil {
		t.Fatal(err)
	}
	wrongLanguage := submitOrdinaryLessonFixture(api, cookie, jsonType, id, strings.NewReader(body))
	if wrongLanguage.Code != 409 {
		t.Fatalf("a different language retrieved a receipt: %d", wrongLanguage.Code)
	}
	hash, err := hashWebPassword("synthetic-password")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.createWebAccount(-43, "another-tester", hash); err != nil {
		t.Fatal(err)
	}
	otherSession := httptest.NewRecorder()
	api.setSessionCookie(otherSession, -43)
	foreign := submitOrdinaryLessonFixture(api, otherSession.Result().Cookies()[0], jsonType, id, strings.NewReader(body))
	if foreign.Code != 409 || gradeCalls != 1 {
		t.Fatalf("another account retrieved a receipt: %d (checks=%d)", foreign.Code, gradeCalls)
	}
}

func TestOrdinaryLessonVoiceReceiptDoesNotRetranscribe(t *testing.T) {
	api, s, cookie := newTestWebAPI(t)
	grantTestPremium(t, s, -42)
	if err := s.saveLesson(-42, "Synthetic voice task"); err != nil {
		t.Fatal(err)
	}
	actor, err := s.getOrCreateUser(-42, "tester")
	if err != nil {
		t.Fatal(err)
	}
	wav := []byte("RIFF synthetic short audio fixture")
	payload, _ := json.Marshal(ordinaryLessonFeedback{Feedback: "Voice feedback.", Transcript: "An example.", FromVoice: true})
	receipt := &ordinaryLessonReceipt{AttemptID: actor.LastLessonAttemptID, Language: actor.LearningLanguage, Interface: actor.InterfaceLanguage,
		Fingerprint: ordinaryLessonInput{voiceBytes: wav, format: "wav"}.fingerprint(api.sessionSecret, actor.TelegramID, actor.LastLessonAttemptID),
		Result:      payload}
	if err := s.completeWebLesson(actor, true, nil, receipt); err != nil {
		t.Fatal(err)
	}
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	part, err := form.CreateFormFile("voice", "demo.wav")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write(wav); err != nil {
		t.Fatal(err)
	}
	if err := form.Close(); err != nil {
		t.Fatal(err)
	}
	// No model or transcription provider is configured. Replay must bypass both.
	rec := submitOrdinaryLessonFixture(api, cookie, form.FormDataContentType(), actor.LastLessonAttemptID, &body)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), "Voice feedback.") {
		t.Fatalf("voice receipt was not replayed: %d %s", rec.Code, rec.Body)
	}
	after, err := s.getOrCreateUser(-42, "tester")
	if err != nil || after.VoiceToday != actor.VoiceToday+1 || after.LessonCount != actor.LessonCount+1 || after.XP != actor.XP+23 {
		t.Fatalf("a voice replay changed the allowance or reward: %v", err)
	}
}

func TestOrdinaryLessonReceiptSurvivesReopenAndExpires(t *testing.T) {
	for _, backend := range []string{"sqlite", "json"} {
		t.Run(backend, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "users.data")
			open := func() (store, func()) {
				if backend == "json" {
					s, err := newJSONStore(path)
					if err != nil {
						t.Fatal(err)
					}
					return s, func() {}
				}
				s, err := newSQLiteStore(path, "")
				if err != nil {
					t.Fatal(err)
				}
				return s, func() { _ = s.db.Close() }
			}
			s, close := open()
			if err := s.saveLesson(74, "Persisted exercise"); err != nil {
				t.Fatal(err)
			}
			actor, err := s.getOrCreateUser(74, "fixture")
			if err != nil {
				t.Fatal(err)
			}
			receipt := &ordinaryLessonReceipt{AttemptID: actor.LastLessonAttemptID, Language: actor.LearningLanguage,
				Interface: actor.InterfaceLanguage, Fingerprint: strings.Repeat("a", 64), Result: json.RawMessage(`{"feedback":"persisted"}`)}
			if err := s.completeWebLesson(actor, false, nil, receipt); err != nil {
				t.Fatal(err)
			}
			close()
			s, close = open()
			defer close()
			got, err := s.loadOrdinaryLessonReceipt(actor, receipt.AttemptID, time.Now())
			if err != nil || got == nil || !strings.Contains(string(got.Result), "persisted") {
				t.Fatalf("receipt lost on reopen: %v", err)
			}
			later := time.Unix(got.ExpiresAt, 0)
			expired, err := s.loadOrdinaryLessonReceipt(actor, receipt.AttemptID, later)
			if err != nil || expired != nil {
				t.Fatalf("receipt still usable at expiry: %v", err)
			}
			if err := s.pruneOrdinaryLessonReceipts(later); err != nil {
				t.Fatal(err)
			}
			removed, err := s.loadOrdinaryLessonReceipt(actor, receipt.AttemptID, later.Add(-time.Second))
			if err != nil || removed != nil {
				t.Fatalf("cleanup did not remove stored receipt: %v", err)
			}
			after, err := s.getOrCreateUser(74, "fixture")
			if err != nil || after.XP != actor.XP+20 || after.LessonCount != actor.LessonCount+1 {
				t.Fatalf("receipt cleanup modified committed progress: %v", err)
			}
		})
	}
}

func TestOrdinaryLessonReceiptExcludedFromBackup(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "main.sqlite")
	s, err := newSQLiteStore(path, "")
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	if err := s.saveLesson(91, "Synthetic backup task"); err != nil {
		t.Fatal(err)
	}
	actor, err := s.getOrCreateUser(91, "fixture")
	if err != nil {
		t.Fatal(err)
	}
	const marker = "backup-fixture-receipt-must-not-remain-in-free-pages"
	receipt := &ordinaryLessonReceipt{AttemptID: actor.LastLessonAttemptID, Language: actor.LearningLanguage,
		Interface: actor.InterfaceLanguage, Fingerprint: strings.Repeat("a", 64), Result: json.RawMessage(`{"feedback":"` + marker + `"}`)}
	if err := s.completeWebLesson(actor, false, nil, receipt); err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC()
	backups := filepath.Join(dir, "backup")
	if err := s.backup(context.Background(), path, backups, now); err != nil {
		t.Fatal(err)
	}
	snapshot := filepath.Join(backups, sqliteBackupName(path, now))
	data, err := os.ReadFile(snapshot)
	if err != nil || bytes.Contains(data, []byte(marker)) {
		t.Fatalf("receipt bytes were retained in published backup: %v", err)
	}
	db, err := newSQLiteStore(snapshot, "")
	if err != nil {
		t.Fatal(err)
	}
	defer db.db.Close()
	progress, err := db.getOrCreateUser(91, "fixture")
	if err != nil || progress.LessonCount != actor.LessonCount+1 || progress.XP != actor.XP+20 {
		t.Fatalf("ordinary progress was lost in backup: %v", err)
	}
	got, err := s.loadOrdinaryLessonReceipt(actor, receipt.AttemptID, now)
	if err != nil || got == nil {
		t.Fatalf("backup redaction touched the running source: %v", err)
	}
}

func TestOrdinaryLessonReceiptMigrationPreservesLegacyActiveLesson(t *testing.T) {
	path := filepath.Join(t.TempDir(), "old.sqlite")
	s, err := newSQLiteStore(path, "")
	if err != nil {
		t.Fatal(err)
	}
	if err := s.saveLesson(95, "Lesson assigned before receipt support"); err != nil {
		t.Fatal(err)
	}
	if err := s.db.Close(); err != nil {
		t.Fatal(err)
	}
	old, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	for _, migration := range []string{"DROP TABLE ordinary_lesson_receipts", "ALTER TABLE users DROP COLUMN lesson_attempt_id"} {
		if _, err := old.Exec(migration); err != nil {
			t.Fatal(err)
		}
	}
	if err := old.Close(); err != nil {
		t.Fatal(err)
	}
	s, err = newSQLiteStore(path, "")
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	legacy, err := s.getOrCreateUser(95, "fixture")
	if err != nil || legacy.LastLessonPrompt != "Lesson assigned before receipt support" || legacy.LastLessonAttemptID != "" {
		t.Fatalf("migration changed a legacy active lesson: %v", err)
	}
	if err := s.completeWebLesson(legacy, false, nil, nil); err != nil {
		t.Fatal(err)
	}
	if err := s.saveLesson(95, "A new lesson"); err != nil {
		t.Fatal(err)
	}
	after, err := s.getOrCreateUser(95, "fixture")
	if err != nil || !validOrdinaryLessonAttemptID(after.LastLessonAttemptID) || after.XP != legacy.XP+20 {
		t.Fatalf("new attempts or legacy progress were not preserved: %v", err)
	}
}
