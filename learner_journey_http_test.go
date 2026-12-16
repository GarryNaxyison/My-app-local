package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

const journeyPrompt = "Say that you went home yesterday."
const journeyTranscript = "I goed home yesterday."
const journeyAudio = "I went home yesterday."
const journeyP1 = "Yesterday, I went home."
const journeyP2 = "On Monday, I went to a museum."
const journeyCapability = "?cap=lesson-text-transfer-v1"
const journeyControlHeader = "X-Neriva-E2E-Control"

type journeyProvider struct {
	generated, checked, unexpected atomic.Int32
}

func (p *journeyProvider) RoundTrip(req *http.Request) (*http.Response, error) {
	defer req.Body.Close()
	reject := func() (*http.Response, error) {
		p.unexpected.Add(1)
		return nil, errors.New("unexpected synthetic journey provider request")
	}
	if req.Method != http.MethodPost || req.URL.Host != "openrouter.ai" || req.URL.Path != "/api/v1/chat/completions" {
		return reject()
	}
	var in struct {
		Messages  []chatMessage `json:"messages"`
		MaxTokens int           `json:"max_tokens"`
	}
	if err := json.NewDecoder(io.LimitReader(req.Body, 128<<10)).Decode(&in); err != nil || len(in.Messages) != 2 {
		return reject()
	}
	raw := ""
	switch in.MaxTokens {
	case 500: // Ordinary lesson generation. An extraction fallback is not allowed.
		if strings.Contains(in.Messages[0].Content, "extract language-learning mistakes") {
			return reject()
		}
		p.generated.Add(1)
		raw = journeyPrompt
	case 900: // This fixture checks one actual submitted learner answer.
		if !strings.Contains(in.Messages[1].Content, journeyTranscript) || !strings.Contains(in.Messages[0].Content, "verbatim span") {
			return reject()
		}
		p.checked.Add(1)
		feedback, why := "Use went for yesterday. Try saying where you went again.", "Go has an irregular past form: went."
		if strings.Contains(in.Messages[1].Content, "Русский") || strings.Contains(in.Messages[1].Content, "Russian") {
			feedback, why = "Используйте went для действия в прошлом. Повторите ответ о себе.", "Went — форма прошедшего времени глагола go."
		}
		entries, err := json.Marshal([]map[string]string{{"word": "goed", "correction": "went.", "explanation": why}})
		if err != nil {
			return reject()
		}
		raw = feedback + "\n" + mistakesSentinel + "\n" + string(entries)
	default:
		return reject()
	}
	body, err := json.Marshal(map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": raw}}}})
	if err != nil {
		return reject()
	}
	return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {"application/json"}}, Body: io.NopCloser(bytes.NewReader(body))}, nil
}

func journeySecret(t *testing.T) string {
	t.Helper()
	var b [32]byte
	if _, err := rand.Read(b[:]); err != nil {
		t.Fatal(err)
	}
	return hex.EncodeToString(b[:])
}

// Shared by the actual HTTP journey and an opt-in browser fixture. There is no
// production flag, environment config loading, real account, or network model.
func newJourneyHandler(t *testing.T, control, browserOrigin string) (*sqliteStore, *journeyProvider, http.Handler) {
	t.Helper()
	s, err := newSQLiteStore(filepath.Join(t.TempDir(), "journey.sqlite"), "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.db.Close() })
	cfg := config{WebAPISessionSecret: journeySecret(t), LessonTextTransferExperiment: true}
	if browserOrigin != "" {
		cfg.WebCORSOrigins = []string{browserOrigin}
	}
	provider := &journeyProvider{}
	b := &bot{cfg: cfg, store: s, openrouter: newOpenRouterClient("journey-local-fixture", "journey-local-fixture", "http://127.0.0.1", "NERIVA test fixture", &http.Client{Transport: provider})}
	api := newWebAPI(cfg, b)
	mux := http.NewServeMux()
	api.register(mux)
	next := api.withCORS(mux)
	testMux := http.NewServeMux()
	testMux.Handle("/api/", next)
	testMux.HandleFunc("GET /__e2e/ready", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, 200, map[string]bool{"ok": true})
	})
	testMux.HandleFunc("POST /__e2e/advance", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if !hmac.Equal([]byte(r.Header.Get(journeyControlHeader)), []byte(control)) {
			writeAPIError(w, http.StatusNotFound, "Fixture control unavailable.")
			return
		}
		user, err := api.currentUser(w, r)
		if err != nil {
			api.writeCurrentUserError(w, err)
			return
		}
		var in struct {
			Origin string `json:"origin_review_id"`
		}
		r.Body = http.MaxBytesReader(w, r.Body, 1024)
		if !decodeJSONRequest(w, r, &in) {
			return
		}
		if !validLessonTextTransferOriginID(in.Origin) {
			writeAPIError(w, 400, "Invalid review reference.")
			return
		}
		var reviewKey string
		for _, entry := range mistakesForLanguage(user) {
			if mistakeLearningReviewID(entry) == in.Origin {
				reviewKey = lessonTextTransferRecordID(entry)
				break
			}
		}
		if reviewKey == "" {
			writeAPIError(w, 404, "No matching practice for this profile.")
			return
		}
		// Move only the existing, uncompleted opt-in marker for the signed-in
		// synthetic profile. Do not seed attempts, receipts, review rows or XP.
		marker, err := sqliteLessonTextTransferMarker(s.db, user.TelegramID, reviewKey)
		if err != nil {
			writeAPIError(w, 500, "Fixture clock failed.")
			return
		}
		due := lessonTextTransferDue(marker)
		if due.IsZero() || marker.CompletedAt != "" {
			writeAPIError(w, 409, "This practice has not been scheduled.")
			return
		}
		now := time.Now().UTC()
		if now.Before(due) {
			stamp := formatDBTime(now.Add(-25 * time.Hour))
			res, err := s.db.Exec(`UPDATE mistake_transfers SET corrected_at=? WHERE telegram_id=? AND review_id=? AND language=? AND corrected_at=? AND completed_at=''`,
				stamp, user.TelegramID, reviewKey, lessonTextTransferLanguage, marker.CorrectedAt)
			if err != nil {
				writeAPIError(w, 500, "Fixture clock failed.")
				return
			}
			n, err := res.RowsAffected()
			if err != nil || n != 1 {
				writeAPIError(w, 409, "Practice changed.")
				return
			}
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
	})
	return s, provider, testMux
}

func TestLearnerJourneyFixtureServer(t *testing.T) {
	portFile := os.Getenv("NERIVA_E2E_PORT_FILE")
	if portFile == "" {
		t.Skip("optional support server for the browser learning journey")
	}
	control := os.Getenv("NERIVA_E2E_CONTROL")
	if len(control) < 32 || !filepath.IsAbs(portFile) {
		t.Fatal("expected a fresh absolute port file and random fixture control token")
	}
	origin := os.Getenv("NERIVA_E2E_BROWSER_ORIGIN")
	if origin != "" {
		u, err := url.Parse(origin)
		ip := net.IP(nil)
		if err == nil && u != nil {
			ip = net.ParseIP(u.Hostname())
		}
		if err != nil || u == nil || u.Scheme != "http" || ip == nil || !ip.IsLoopback() || u.Port() == "" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" {
			t.Fatal("only an exact HTTP loopback browser origin is supported")
		}
	}
	_, _, handler := newJourneyHandler(t, control, origin)
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	addr := "http://" + ln.Addr().String()
	f, err := os.OpenFile(portFile, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		t.Fatalf("cannot create fresh fixture port file: %v", err)
	}
	_, err = fmt.Fprintln(f, addr)
	closeErr := f.Close()
	if err != nil || closeErr != nil {
		t.Fatal("cannot write fixture port file")
	}
	server := &http.Server{Handler: handler, ReadHeaderTimeout: 4 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 20 * time.Second, IdleTimeout: 20 * time.Second}
	t.Log("synthetic NERIVA journey fixture ready on loopback")
	timer := time.AfterFunc(5*time.Minute, func() {
		ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
		defer cancel()
		_ = server.Shutdown(ctx)
	})
	defer timer.Stop()
	if err = server.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
		t.Fatal(err)
	}
}

type learnerJourneyClient struct {
	t      *testing.T
	server string
	http   *http.Client
}

func newLearnerJourneyClient(t *testing.T, origin string) *learnerJourneyClient {
	t.Helper()
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	transport := &http.Transport{Proxy: nil}
	t.Cleanup(transport.CloseIdleConnections)
	return &learnerJourneyClient{t, origin, &http.Client{Jar: jar, Transport: transport, Timeout: 6 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

func (c *learnerJourneyClient) req(method, path string, input any, status int, headers ...map[string]string) map[string]any {
	c.t.Helper()
	var b bytes.Buffer
	if input != nil {
		if err := json.NewEncoder(&b).Encode(input); err != nil {
			c.t.Fatal(err)
		}
	}
	req, err := http.NewRequest(method, c.server+path, &b)
	if err != nil {
		c.t.Fatal(err)
	}
	if input != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if len(headers) > 0 {
		for k, v := range headers[0] {
			req.Header.Set(k, v)
		}
	}
	res, err := c.http.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	defer res.Body.Close()
	var got map[string]any
	err = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&got)
	if res.StatusCode != status || err != nil {
		c.t.Fatalf("%s %s: status %d, expected %d; parsed JSON: %v", method, path, res.StatusCode, status, err == nil)
	}
	return got
}

func journeyMap(t *testing.T, b map[string]any, key string) map[string]any {
	t.Helper()
	v, ok := b[key].(map[string]any)
	if !ok {
		t.Fatalf("missing %s in journey state", key)
	}
	return v
}

func journeyText(t *testing.T, b map[string]any, key string) string {
	t.Helper()
	v, ok := b[key].(string)
	if !ok || v == "" {
		t.Fatalf("missing %s in journey state", key)
	}
	return v
}
func journeyItems(t *testing.T, b map[string]any, key string) []any {
	t.Helper()
	if b[key] == nil {
		return nil
	}
	v, ok := b[key].([]any)
	if !ok {
		t.Fatalf("invalid %s list", key)
	}
	return v
}

func journeyProgress(b map[string]any) [5]any {
	return [5]any{b["xp"], b["lesson_count"], b["lessons_today"], b["voice_today"], b["daily_bonus_claims"]}
}

func TestLearnerJourneyHTTP(t *testing.T) {
	control := journeySecret(t)
	s, p, handler := newJourneyHandler(t, control, "")
	server := httptest.NewServer(handler)
	defer server.Close()
	a, b := newLearnerJourneyClient(t, server.URL), newLearnerJourneyClient(t, server.URL)
	const session = "/api/session"
	const reviews = "/api/learning-reviews"
	b.capabilitiesNotBeforeSignIn()
	a.req("POST", "/api/lesson/start", map[string]any{}, 401)
	register := func(c *learnerJourneyClient, login string) {
		t.Helper()
		registered := c.req("POST", "/api/auth/register", map[string]string{"login": login, "password": "SyntheticA2!TestOnly", "password_confirm": "SyntheticA2!TestOnly"}, 200)
		if registered["authenticated"] != true || journeyMap(t, registered, "account")["login"] != login || journeyMap(t, registered, "user")["is_owner"] != false {
			t.Fatal("only a genuine synthetic learner registration is expected")
		}
	}
	register(a, "journey.alpha")
	register(b, "journey.beta")
	a.req("POST", "/api/auth/logout", map[string]any{}, 200)
	if a.req("GET", session, nil, 200)["authenticated"] != false {
		t.Fatal("logout left a visible learner session")
	}
	a.req("POST", "/api/auth/login", map[string]string{"login": "journey.alpha", "password": "wrong-synthetic"}, 401)
	login := a.req("POST", "/api/auth/login", map[string]string{"login": "journey.alpha", "password": "SyntheticA2!TestOnly"}, 200)
	if journeyMap(t, login, "account")["login"] != "journey.alpha" {
		t.Fatal("genuine login not restored")
	}
	settings := a.req("POST", "/api/settings", map[string]string{"interface_language": "ru", "learning_language": "en", "level": "A2"}, 200)
	profile := journeyMap(t, settings, "user")
	if profile["interface_language"] != "ru" || profile["learning_language"] != "en" || profile["level"] != "A2" || profile["premium"] != false {
		t.Fatal("learner settings were not applied")
	}
	initial := journeyProgress(profile)
	first := a.req("POST", "/api/lesson/start", map[string]any{}, 200)
	attempt := journeyText(t, first, "lesson_attempt_id")
	if first["lesson"] != journeyPrompt {
		t.Fatal("synthetic exercise did not start")
	}
	resumed := a.req("POST", "/api/lesson/start", map[string]any{}, 200)
	if resumed["lesson_attempt_id"] != attempt || p.generated.Load() != 1 {
		t.Fatal("resuming regenerated the lesson")
	}
	active := journeyMap(t, a.req("GET", session, nil, 200), "user")
	if active["active_lesson_attempt_id"] != attempt || active["active_lesson_prompt"] != journeyPrompt || journeyProgress(active) != initial {
		t.Fatal("active lesson did not survive round trip")
	}
	answer := map[string]string{"text": journeyTranscript}
	head := map[string]string{ordinaryLessonAttemptHeader: attempt}
	feedback := a.req("POST", "/api/lesson/answer", answer, 200, head)
	mistakes := journeyItems(t, feedback, "mistakes")
	if len(mistakes) != 1 || mistakes[0].(map[string]any)["word"] != "goed" || mistakes[0].(map[string]any)["correction"] != "went" || feedback["transcript"] != journeyTranscript || feedback["correction_audio_text"] != journeyAudio || feedback["replayed"] != false {
		t.Fatal("ordinary response did not reach grounded feedback")
	}
	proof := journeyMap(t, feedback, "text_retry")
	challenge := journeyText(t, proof, "challenge_id")
	if proof["level"] != "A2" || proof["source_lesson_attempt_id"] != attempt {
		t.Fatal("retry lost source or A2 scope")
	}
	state := journeyProgress(journeyMap(t, feedback, "user"))
	if state[0] != initial[0].(float64)+20 || state[1] != initial[1].(float64)+1 || state[2] != initial[2].(float64)+1 || state[3] != initial[3] || state[4] != initial[4] {
		t.Fatal("lesson progress should be awarded exactly once")
	}
	a.req("POST", "/api/lesson/answer", map[string]string{"text": "I went home yesterday."}, 409, head)
	replay := a.req("POST", "/api/lesson/answer", answer, 200, head)
	if replay["replayed"] != true || !reflect.DeepEqual(replay["text_retry"], proof) || journeyProgress(journeyMap(t, replay, "user")) != state || p.checked.Load() != 1 {
		t.Fatal("technical replay cannot change correction or reward")
	}
	retry := map[string]string{"source_lesson_attempt_id": attempt, "challenge_id": challenge, "text": "I went to work yesterday."}
	unchecked := a.req("POST", "/api/lesson/text-retry"+journeyCapability, retry, 200)
	if unchecked["outcome"] != "not_checked" || unchecked["transfer_enrollment"] != nil {
		t.Fatal("changed meaning should not open P2")
	}
	retry["text"] = journeyP1
	b.req("POST", "/api/lesson/text-retry"+journeyCapability, retry, 409)
	legacyP1 := a.req("POST", "/api/lesson/text-retry", retry, 200)
	if legacyP1["outcome"] != "accepted" || legacyP1["transfer_enrollment"] != nil {
		t.Fatal("legacy client unexpectedly got P2 metadata")
	}
	p1 := a.req("POST", "/api/lesson/text-retry"+journeyCapability, retry, 200)
	if p1["outcome"] != "accepted" || p1["xp"] != nil {
		t.Fatal("P1 was not accepted as non-rewarding")
	}
	proposal := journeyMap(t, p1, "transfer_enrollment")
	origin := journeyText(t, proposal, "origin_review_id")
	enroll := map[string]string{"origin_review_id": origin, "enrollment_proof": journeyText(t, proposal, "enrollment_proof")}
	legacy := journeyOnlyReview(t, a.req("GET", reviews, nil, 200), origin)
	if legacy["text_transfer"] != nil {
		t.Fatal("legacy review gained P2")
	}
	ctrl := map[string]string{journeyControlHeader: control}
	advance := map[string]string{"origin_review_id": origin}
	a.req("POST", "/__e2e/advance", advance, 409, ctrl) // P1 success alone never enrolls.
	b.req("POST", "/api/lesson/text-transfer/enroll"+journeyCapability, enroll, 409)
	a.req("POST", "/api/lesson/text-transfer/enroll", enroll, 404)
	enrolled := a.req("POST", "/api/lesson/text-transfer/enroll"+journeyCapability, enroll, 200)
	due, err := time.Parse(time.RFC3339, journeyText(t, enrolled, "due_at"))
	if err != nil || enrolled["status"] != "scheduled" || time.Until(due) < 23*time.Hour || time.Until(due) > 25*time.Hour {
		t.Fatal("opt-in due date is not tomorrow")
	}
	same := a.req("POST", "/api/lesson/text-transfer/enroll"+journeyCapability, enroll, 200)
	if same["due_at"] != enrolled["due_at"] {
		t.Fatal("replaying enrollment moved due time")
	}
	if early := journeyOnlyReview(t, a.req("GET", reviews+journeyCapability, nil, 200), origin); !reflect.DeepEqual(early, legacy) {
		t.Fatal("opt-in changed the early queue or surfaced premature action")
	}
	if len(journeyItems(t, b.req("GET", reviews+journeyCapability, nil, 200), "items")) != 0 {
		t.Fatal("second profile saw a foreign review")
	}
	b.req("POST", "/__e2e/advance", advance, 404, ctrl)
	a.req("POST", "/__e2e/advance", advance, 404)
	a.req("POST", "/__e2e/advance", advance, 200, ctrl)
	a.req("POST", "/__e2e/advance", advance, 200, ctrl)
	if old := journeyOnlyReview(t, a.req("GET", reviews, nil, 200), origin); !reflect.DeepEqual(old, legacy) {
		t.Fatal("legacy review changes after fixture clock")
	}
	dueRow := journeyOnlyReview(t, a.req("GET", reviews+journeyCapability, nil, 200), origin)
	action := journeyMap(t, dueRow, "text_transfer")
	delete(dueRow, "text_transfer")
	if !reflect.DeepEqual(dueRow, legacy) || !strings.Contains(journeyText(t, action, "instruction"), "музей") {
		t.Fatal("Today did not add localized P2 to the same row")
	}
	p2 := map[string]string{"origin_review_id": origin, "challenge_id": journeyText(t, action, "challenge_id"), "text": journeyP2}
	a.req("POST", "/api/settings", map[string]string{"interface_language": "en"}, 200)
	a.req("POST", "/api/lesson/text-transfer/check"+journeyCapability, p2, 409)
	a.req("POST", "/api/settings", map[string]string{"interface_language": "ru"}, 200)
	row := journeyOnlyReview(t, a.req("GET", reviews+journeyCapability, nil, 200), origin)
	p2["challenge_id"] = journeyText(t, journeyMap(t, row, "text_transfer"), "challenge_id")
	b.req("POST", "/api/lesson/text-transfer/check"+journeyCapability, p2, 409)
	p2["text"] = "I went home yesterday."
	wrong := a.req("POST", "/api/lesson/text-transfer/check"+journeyCapability, p2, 200)
	if wrong["outcome"] != "not_checked" {
		t.Fatal("P2 accepted the old setting")
	}
	p2["text"] = journeyP2
	accepted := a.req("POST", "/api/lesson/text-transfer/check"+journeyCapability, p2, 200)
	if accepted["outcome"] != "accepted" || accepted["xp"] != nil || accepted["user"] != nil {
		t.Fatal("P2 did not accept without XP")
	}
	p2["text"] = "I went to the museum on Monday."
	again := a.req("POST", "/api/lesson/text-transfer/check"+journeyCapability, p2, 200)
	if !reflect.DeepEqual(again, accepted) {
		t.Fatal("canonical answer replay changed result")
	}
	if len(journeyItems(t, a.req("GET", reviews+journeyCapability, nil, 200), "items")) != 0 || len(journeyItems(t, a.req("GET", reviews, nil, 200), "items")) != 0 {
		t.Fatal("successful transfer must consume exact original and not add a duplicate")
	}
	end := a.req("GET", session, nil, 200)
	if journeyProgress(journeyMap(t, end, "user")) != state || p.generated.Load() != 1 || p.checked.Load() != 1 || p.unexpected.Load() != 0 {
		t.Fatal("journey added a second model call or reward")
	}
	var completed int
	if err := s.db.QueryRow("SELECT count(*) FROM mistake_transfers WHERE language=? AND completed_at<>''", lessonTextTransferLanguage).Scan(&completed); err != nil || completed != 1 {
		t.Fatal("single transfer completion was not durable")
	}
	var noteCount int
	err = s.db.QueryRow("SELECT count(*) FROM mistakes WHERE word=?", "goed").Scan(&noteCount)
	if err != nil || noteCount != 0 {
		t.Fatal("original synthetic mistake remained after transfer")
	}
	a.req("POST", "/api/auth/logout", map[string]any{}, 200)
	a.req("GET", reviews+journeyCapability, nil, 401)
}

func (c *learnerJourneyClient) capabilitiesNotBeforeSignIn() {
	c.t.Helper()
	if c.req("GET", "/api/session", nil, 200)["authenticated"] != false {
		c.t.Fatal("expected an anonymous start")
	}
	c.req("GET", "/api/learning-reviews"+journeyCapability, nil, 401)
}

func journeyOnlyReview(t *testing.T, response map[string]any, id string) map[string]any {
	t.Helper()
	rows := journeyItems(t, response, "items")
	if len(rows) != 1 {
		t.Fatalf("expected one review, found %d", len(rows))
	}
	row, ok := rows[0].(map[string]any)
	if !ok || row["id"] != id || row["source"] != "mistake" {
		t.Fatal("recognizable original review was not carried through Today")
	}
	return row
}
