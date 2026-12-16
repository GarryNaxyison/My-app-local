package main

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func seedOrdinaryLessonTextRetry(t *testing.T, s store, id int64, lang, ui string, result ordinaryLessonFeedback, secret []byte) string {
	t.Helper()
	if err := s.setLearningLanguage(id, lang); err != nil {
		t.Fatal(err)
	}
	if err := s.setInterfaceLanguage(id, ui); err != nil {
		t.Fatal(err)
	}
	if err := s.saveLesson(id, "A synthetic fixture about what you did yesterday."); err != nil {
		t.Fatal(err)
	}
	user, err := s.getOrCreateUser(id, "tester")
	if err != nil {
		t.Fatal(err)
	}
	payload, err := json.Marshal(result)
	if err != nil {
		t.Fatal(err)
	}
	receipt := &ordinaryLessonReceipt{
		AttemptID: user.LastLessonAttemptID, Language: user.LearningLanguage, Interface: user.InterfaceLanguage,
		Fingerprint: ordinaryLessonInput{text: result.Transcript}.fingerprint(secret, id, user.LastLessonAttemptID),
		Result:      payload,
	}
	if err := s.completeWebLesson(user, result.FromVoice, result.Mistakes, receipt); err != nil {
		t.Fatal(err)
	}
	return receipt.AttemptID
}

func ordinaryLessonTextRetryFixture() ordinaryLessonFeedback {
	return ordinaryLessonFeedback{
		Feedback: "Synthetic lesson result.", Transcript: "I goed home yesterday.",
		Mistakes: []mistakeEntry{{Word: "goed", Correction: "went", Explanation: "Use the past tense.", AddedAt: time.Now().UTC()}},
	}
}

func ordinaryLessonTextRetryFromReplay(t *testing.T, api *webAPI, cookie *http.Cookie, attempt, text string) map[string]any {
	t.Helper()
	body, err := json.Marshal(map[string]string{"text": text})
	if err != nil {
		t.Fatal(err)
	}
	rec := submitOrdinaryLessonFixture(api, cookie, "application/json", attempt, strings.NewReader(string(body)))
	var result map[string]any
	if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &result) != nil || result["replayed"] != true {
		t.Fatalf("replay failed: %d %s", rec.Code, rec.Body)
	}
	return result
}

func TestOrdinaryLessonTextRetryChecksMeaningWithoutRewards(t *testing.T) {
	api, s, cookie := newTestWebAPI(t)
	result := ordinaryLessonTextRetryFixture()
	id := seedOrdinaryLessonTextRetry(t, s, -42, "en", "ru", result, api.sessionSecret)
	feedback := ordinaryLessonTextRetryFromReplay(t, api, cookie, id, result.Transcript)
	challenge, ok := feedback["text_retry"].(map[string]any)
	if !ok || challenge["source_lesson_attempt_id"] != id || challenge["challenge_id"] == "" || challenge["challenge_id"] == nil ||
		!strings.Contains(strings.ToLower(ordinaryLessonTextRetryString(challenge["instruction"])), "смысл") {
		t.Fatalf("no grounded localized retry challenge in completed feedback: %#v", feedback)
	}
	before, _, err := s.getUser(-42)
	if err != nil {
		t.Fatal(err)
	}
	var habitBefore string
	if err = s.db.QueryRow("SELECT updated_at FROM habit_days WHERE telegram_id=-42").Scan(&habitBefore); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct{ name, answer, want, feedback string }{
		{"same meaning", "I went home yesterday.", "accepted", "смысл"},
		{"fronted adverb", "Yesterday,   I went HOME.", "accepted", "смысл"},
		{"accepted each time", "Yesterday I went home", "accepted", "смысл"},
		{"negation", "I didn't go home yesterday.", "not_checked", "только"},
		{"different time", "I went home today.", "not_checked", "только"},
		{"different destination", "I went to work yesterday.", "not_checked", "только"},
		{"possibly valid paraphrase", "I returned home yesterday.", "not_checked", "только"},
		{"original uncorrected", "I goed home yesterday.", "not_checked", "только"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			status, response := requestJSONRaw(t, api, cookie, http.MethodPost, "/api/lesson/text-retry", map[string]any{
				"source_lesson_attempt_id": id, "challenge_id": challenge["challenge_id"], "text": tc.answer,
			})
			if status != http.StatusOK || response["outcome"] != tc.want || !strings.Contains(strings.ToLower(ordinaryLessonTextRetryString(response["feedback"])), tc.feedback) ||
				response["xp"] != nil || response["user"] != nil || response["text"] != nil {
				t.Fatalf("wrong evaluation contract for %q: %d %#v", tc.answer, status, response)
			}
		})
	}
	after, _, err := s.getUser(-42)
	if err != nil || !reflect.DeepEqual(before, after) {
		t.Fatalf("practice modified learner state: %v", err)
	}
	var habitAfter string
	if err = s.db.QueryRow("SELECT updated_at FROM habit_days WHERE telegram_id=-42").Scan(&habitAfter); err != nil || habitBefore != habitAfter {
		t.Fatalf("practice changed habit day: %v", err)
	}
}

func TestOrdinaryLessonTextRetryUnavailableAcrossScopeChanges(t *testing.T) {
	api, s, cookie := newTestWebAPI(t)
	result := ordinaryLessonTextRetryFixture()
	id := seedOrdinaryLessonTextRetry(t, s, -42, "en", "en", result, api.sessionSecret)
	feedback := ordinaryLessonTextRetryFromReplay(t, api, cookie, id, result.Transcript)
	challenge, ok := feedback["text_retry"].(map[string]any)
	if !ok || !strings.Contains(strings.ToLower(ordinaryLessonTextRetryString(challenge["instruction"])), "meaning") {
		t.Fatalf("missing English challenge: %#v", feedback)
	}
	good := challenge["challenge_id"].(string)
	query := func(c *http.Cookie, source, proof, text string) (int, map[string]any) {
		return requestJSONRaw(t, api, c, http.MethodPost, "/api/lesson/text-retry", map[string]string{
			"source_lesson_attempt_id": source, "challenge_id": proof, "text": text,
		})
	}
	if status, _ := query(nil, id, good, "I went home yesterday."); status != http.StatusUnauthorized {
		t.Fatalf("signed-in account not required: %d", status)
	}
	if status, _ := query(cookie, id, good, " "); status != http.StatusBadRequest {
		t.Fatalf("blank input not rejected: %d", status)
	}
	if status, _ := query(cookie, id, good, strings.Repeat("x", 5000)); status != http.StatusBadRequest {
		t.Fatalf("oversized input not rejected: %d", status)
	}
	unknown, err := newOrdinaryLessonAttemptID()
	if err != nil {
		t.Fatal(err)
	}
	assertUnavailable := func(c *http.Cookie, source, proof string) map[string]any {
		t.Helper()
		status, body := query(c, source, proof, "I went home yesterday.")
		if status != http.StatusConflict || body["outcome"] != nil || body["error"].(map[string]any)["code"] != "text_retry_unavailable" {
			t.Fatalf("challenge scope mismatch must be unavailable: %d %#v", status, body)
		}
		return body
	}
	missing := assertUnavailable(cookie, unknown, good)
	badFirst := "f"
	if strings.HasPrefix(good, badFirst) {
		badFirst = "0"
	}
	assertUnavailable(cookie, id, badFirst+good[1:])
	hash, err := hashWebPassword("synthetic-other-profile")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.createWebAccount(-43, "other-tester", hash); err != nil {
		t.Fatal(err)
	}
	if _, err := s.getOrCreateUser(-43, "other-tester"); err != nil {
		t.Fatal(err)
	}
	other := httptest.NewRecorder()
	api.setSessionCookie(other, -43)
	foreign := assertUnavailable(other.Result().Cookies()[0], id, good)
	if !reflect.DeepEqual(missing, foreign) {
		t.Fatalf("wrong account received distinguishable receipt information: %#v vs %#v", missing, foreign)
	}
	if err := s.setLearningLanguage(-42, "de"); err != nil {
		t.Fatal(err)
	}
	assertUnavailable(cookie, id, good)
	if err := s.setLearningLanguage(-42, "en"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec("UPDATE ordinary_lesson_receipts SET expires_at=? WHERE telegram_id=-42", time.Now().Unix()-1); err != nil {
		t.Fatal(err)
	}
	assertUnavailable(cookie, id, good)

	fresh := seedOrdinaryLessonTextRetry(t, s, -42, "en", "en", result, api.sessionSecret)
	freshFeedback := ordinaryLessonTextRetryFromReplay(t, api, cookie, fresh, result.Transcript)
	freshProof := freshFeedback["text_retry"].(map[string]any)["challenge_id"].(string)
	assertUnavailable(cookie, fresh, good)
	if err := s.saveLesson(-42, "Another synthetic task"); err != nil {
		t.Fatal(err)
	}
	assertUnavailable(cookie, fresh, freshProof)
	if replay := ordinaryLessonTextRetryFromReplay(t, api, cookie, fresh, result.Transcript); replay["text_retry"] != nil {
		t.Fatalf("previous receipt offered practice during a new active lesson: %#v", replay)
	}
	newActive, _, err := s.getUser(-42)
	if err != nil || newActive.LastLessonAttemptID == "" || newActive.LastLessonAttemptID == fresh ||
		newActive.LastLessonPrompt != "Another synthetic task" {
		t.Fatalf("retry touched the next ordinary lesson: %v", err)
	}
}

func TestOrdinaryLessonTextRetryDoesNotInventACorrection(t *testing.T) {
	api, s, cookie := newTestWebAPI(t)
	for _, tc := range []struct{ name, text, word, correction, lang, ui string }{
		{"unrelated feedback", "I goed home yesterday.", "home", "to the park", "en", "ru"},
		{"not grounded in this answer", "She goed home yesterday.", "goed", "went", "en", "ru"},
		{"unsupported learner language", "I goed home yesterday.", "goed", "went", "de", "ru"},
		{"unsupported UI", "I goed home yesterday.", "goed", "went", "en", "de"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			result := ordinaryLessonTextRetryFixture()
			result.Transcript = tc.text
			result.Mistakes[0].Word, result.Mistakes[0].Correction = tc.word, tc.correction
			id := seedOrdinaryLessonTextRetry(t, s, -42, tc.lang, tc.ui, result, api.sessionSecret)
			if response := ordinaryLessonTextRetryFromReplay(t, api, cookie, id, result.Transcript); response["text_retry"] != nil {
				t.Fatalf("unsupported correction produced a challenge: %#v", response)
			}
		})
	}
}

func ordinaryLessonTextRetryString(value any) string {
	text, _ := value.(string)
	return text
}

func TestOrdinaryLessonTextRetryFromFirstResponseAndLegacy(t *testing.T) {
	api, s, cookie := newTestWebAPI(t)
	providerCalls := 0
	api.bot.openrouter = newOpenRouterClient("synthetic-fixture", "test", "http://localhost", "test", &http.Client{
		Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
			providerCalls++
			result := "Synthetic feedback.\n" + mistakesSentinel + "\n" + `[{ "word":"goed", "correction":"went", "explanation":"Past form." }]`
			payload, err := json.Marshal(map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": result}}}})
			if err != nil {
				t.Fatal(err)
			}
			return &http.Response{StatusCode: http.StatusOK, Header: make(http.Header), Body: io.NopCloser(bytes.NewReader(payload))}, nil
		}),
	})
	if err := s.saveLesson(-42, "Say that you went home yesterday."); err != nil {
		t.Fatal(err)
	}
	const textBody = `{"text":"I goed home yesterday."}`
	user, _, err := s.getUser(-42)
	if err != nil {
		t.Fatal(err)
	}
	id := user.LastLessonAttemptID
	first := submitOrdinaryLessonFixture(api, cookie, "application/json", id, strings.NewReader(textBody))
	var response map[string]any
	if err := json.Unmarshal(first.Body.Bytes(), &response); err != nil || first.Code != http.StatusOK || response["replayed"] != false {
		t.Fatalf("first answer failed: %d %s (%v)", first.Code, first.Body, err)
	}
	challenge, ok := response["text_retry"].(map[string]any)
	if !ok || challenge["source_lesson_attempt_id"] != id || challenge["level"] != "A2" ||
		first.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("first answer did not expose a private challenge: %#v", response)
	}
	proof, _ := hex.DecodeString(ordinaryLessonTextRetryString(challenge["challenge_id"]))
	expiry, err := time.Parse(time.RFC3339, ordinaryLessonTextRetryString(challenge["expires_at"]))
	if err != nil || len(proof) != 32 || time.Until(expiry) > 15*time.Minute || time.Until(expiry) < 14*time.Minute {
		t.Fatal("challenge proof and expiry must be bounded")
	}
	replay := ordinaryLessonTextRetryFromReplay(t, api, cookie, id, "I goed home yesterday.")
	if !reflect.DeepEqual(replay["text_retry"], challenge) || providerCalls != 1 {
		t.Fatal("technical replay did not retain the original practice challenge")
	}

	request := map[string]any{"source_lesson_attempt_id": id, "challenge_id": challenge["challenge_id"], "text": "I went home yesterday."}
	if _, err := s.db.Exec("UPDATE web_accounts SET session_nonce=? WHERE user_id=-42", "synthetic-rotated-auth"); err != nil {
		t.Fatal(err)
	}
	result := httptest.NewRecorder()
	api.setSessionCookie(result, -42)
	fresh := result.Result().Cookies()[0]
	if status, _ := requestJSONRaw(t, api, cookie, http.MethodPost, "/api/lesson/text-retry", request); status != http.StatusUnauthorized {
		t.Fatalf("old credential was accepted after generation change: %d", status)
	}
	if status, _ := requestJSONRaw(t, api, fresh, http.MethodPost, "/api/lesson/text-retry", request); status != http.StatusConflict {
		t.Fatalf("challenge crossed credential generation: %d", status)
	}

	if err := s.saveLesson(-42, "Use the web lesson from an old client."); err != nil {
		t.Fatal(err)
	}
	legacy := submitOrdinaryLessonFixture(api, fresh, "application/json", "", strings.NewReader(textBody))
	response = nil
	if err := json.Unmarshal(legacy.Body.Bytes(), &response); err != nil || legacy.Code != http.StatusOK ||
		response["text_retry"] != nil || providerCalls != 2 {
		t.Fatalf("legacy completion changed: %d %#v (%v)", legacy.Code, response, err)
	}
	retry := submitOrdinaryLessonFixture(api, fresh, "application/json", "", strings.NewReader(textBody))
	if retry.Code != http.StatusConflict || providerCalls != 2 {
		t.Fatalf("legacy resend changed: %d", retry.Code)
	}
}

func TestOrdinaryLessonTextRetryJSONReadIsScopedAndDoesNotWrite(t *testing.T) {
	path := filepath.Join(t.TempDir(), "synthetic-user.json")
	s, err := newJSONStore(path)
	if err != nil {
		t.Fatal(err)
	}
	result := ordinaryLessonTextRetryFixture()
	secret := []byte("synthetic-retry-key")
	id := seedOrdinaryLessonTextRetry(t, s, 74, "en", "ru", result, secret)
	before, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	s, err = newJSONStore(path)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC()
	source, err := s.readOrdinaryLessonTextRetry(74, id, now)
	if err != nil || !source.supported() {
		t.Fatalf("saved receipt not readable in reopened JSON fixture: %v", err)
	}
	for _, read := range []struct {
		account int64
		attempt string
		at      time.Time
	}{
		{75, id, now},
		{74, strings.Repeat("f", 32), now},
		{74, id, time.Unix(source.ExpiresAt, 0)},
	} {
		if scoped, err := s.readOrdinaryLessonTextRetry(read.account, read.attempt, read.at); err != nil || scoped != nil {
			t.Fatalf("JSON store offered foreign, wrong, or expired receipt: %v", err)
		}
	}
	after, err := os.ReadFile(path)
	if err != nil || !bytes.Equal(before, after) {
		t.Fatalf("retry read modified JSON file: %v", err)
	}
}
