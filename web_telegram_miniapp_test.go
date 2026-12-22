package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"
)

const miniAppFixtureToken = "1234:synthetic-test-token-not-a-real-token"
const miniAppFixturePath = "/api/auth/telegram/mini-app"

func miniAppFixtureValues(id int64, date time.Time, queryID string) url.Values {
	return url.Values{
		"auth_date": {fmt.Sprint(date.Unix())},
		"query_id":  {queryID},
		"user":      {fmt.Sprintf(`{"id":%d,"first_name":"Fixture learner","username":"fixture"}`, id)},
		"signature": {"synthetic_ed25519_field"},
	}
}

func miniAppFixtureSign(values url.Values) string {
	keys := make([]string, 0, len(values))
	for k := range values {
		if k != "hash" {
			keys = append(keys, k)
		}
	}
	sort.Strings(keys)
	lines := make([]string, 0, len(keys))
	for _, k := range keys {
		lines = append(lines, k+"="+values.Get(k))
	}
	keyMAC := hmac.New(sha256.New, []byte("WebAppData"))
	keyMAC.Write([]byte(miniAppFixtureToken))
	dataMAC := hmac.New(sha256.New, keyMAC.Sum(nil))
	dataMAC.Write([]byte(strings.Join(lines, "\n")))
	values.Set("hash", hex.EncodeToString(dataMAC.Sum(nil)))
	return values.Encode()
}

func miniAppFixtureAPI(t *testing.T) (*webAPI, *sqliteStore, string, *http.Cookie) {
	t.Helper()
	db := filepath.Join(t.TempDir(), "miniapp.sqlite")
	store, err := newSQLiteStore(db, "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.db.Close() })
	hash, err := hashWebPassword("fixture-password-only")
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []int64{1001, 1002, 1003, -42} {
		if _, err = store.createWebAccount(id, fmt.Sprintf("learner%d", id+10000), hash); err != nil {
			t.Fatal(err)
		}
		if _, err = store.getOrCreateUser(id, "Original learner"); err != nil {
			t.Fatal(err)
		}
	}
	// Existing Telegram-only learning state is not consent to create a web account.
	if _, err = store.getOrCreateUser(2001, "Bot-only learner"); err != nil {
		t.Fatal(err)
	}
	cfg := config{TelegramBotToken: miniAppFixtureToken, TelegramMiniAppEnabled: true, WebAPISessionSecret: "mini-app-fixture-separate-session-key", WebCookieSecure: true, WebAppURL: "https://neriva.test/app", OwnerID: "1003"}
	api := newWebAPI(cfg, &bot{cfg: cfg, store: store})
	rec := httptest.NewRecorder()
	api.setSessionCookie(rec, -42)
	return api, store, db, rec.Result().Cookies()[0]
}

func miniAppRequest(api *webAPI, method string, body []byte, origin, media string, cookie *http.Cookie) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, "https://neriva.test"+miniAppFixturePath, bytes.NewReader(body))
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	if media != "" {
		req.Header.Set("Content-Type", media)
	}
	if cookie != nil {
		req.AddCookie(cookie)
	}
	rec := httptest.NewRecorder()
	mux := http.NewServeMux()
	api.register(mux)
	api.withCORS(mux).ServeHTTP(rec, req)
	return rec
}

func miniAppJSON(raw string) []byte {
	b, _ := json.Marshal(map[string]string{"init_data": raw})
	return b
}

func miniAppResponse(t *testing.T, rec *httptest.ResponseRecorder, want int) {
	t.Helper()
	if rec.Code != want {
		t.Fatalf("Mini App HTTP=%d, want %d; body=%s", rec.Code, want, rec.Body.String())
	}
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("auth response unexpectedly cacheable: %q", rec.Header().Get("Cache-Control"))
	}
	if want != 200 && len(rec.Result().Cookies()) != 0 {
		t.Fatal("rejected proof issued/cleared a session cookie")
	}
}

func TestMiniAppExistingIdentityAndNoImplicitMerge(t *testing.T) {
	api, store, _, negativeCookie := miniAppFixtureAPI(t)
	now := time.Now().UTC()
	original, _, err := store.getUser(1001)
	if err != nil {
		t.Fatal(err)
	}
	body := miniAppJSON(miniAppFixtureSign(miniAppFixtureValues(1001, now, "conflict")))
	miniAppResponse(t, miniAppRequest(api, "POST", body, "https://neriva.test", "application/json", negativeCookie), 409)
	body = miniAppJSON(miniAppFixtureSign(miniAppFixtureValues(1001, now, "initial")))
	r := miniAppRequest(api, "POST", body, "https://neriva.test", "application/json", nil)
	miniAppResponse(t, r, 200)
	cookies := r.Result().Cookies()
	if len(cookies) != 1 || !cookies[0].Secure || !cookies[0].HttpOnly {
		t.Fatal("expected one secure HTTP-only session cookie")
	}
	req := httptest.NewRequest("GET", "https://neriva.test/api/session", nil)
	req.AddCookie(cookies[0])
	if id, ok := api.sessionUserID(req); !ok || id != 1001 {
		t.Fatal("cookie not scoped to signed identity")
	}
	var payload map[string]any
	if err = json.Unmarshal(r.Body.Bytes(), &payload); err != nil || payload["authenticated"] != true {
		t.Fatal("missing authenticated session")
	}
	if after, _, _ := store.getUser(1001); after.FirstName != original.FirstName || after.XP != original.XP || after.Plan != original.Plan {
		t.Fatal("Mini App changed protected learning or profile state")
	}
	if _, exists, _ := store.getWebAccountByUserID(-42); !exists {
		t.Fatal("existing independent web account was removed")
	}
	body = miniAppJSON(miniAppFixtureSign(miniAppFixtureValues(1002, now, "cookie-other-positive")))
	miniAppResponse(t, miniAppRequest(api, "POST", body, "https://neriva.test", "application/json", cookies[0]), 409)
	body = miniAppJSON(miniAppFixtureSign(miniAppFixtureValues(1001, now, "same-positive-cookie")))
	miniAppResponse(t, miniAppRequest(api, "POST", body, "https://neriva.test", "application/json", cookies[0]), 200)
	for _, id := range []int64{1003, 2001, 3001} {
		body = miniAppJSON(miniAppFixtureSign(miniAppFixtureValues(id, now, fmt.Sprint(id))))
		miniAppResponse(t, miniAppRequest(api, "POST", body, "https://neriva.test", "application/json", nil), 403)
	}
	if _, exists, _ := store.getWebAccountByUserID(2001); exists {
		t.Fatal("bot-only account auto-created a web login")
	}
	if _, exists, _ := store.getUser(3001); exists {
		t.Fatal("unrelated signed profile auto-created a user")
	}
}

func TestMiniAppProofValidation(t *testing.T) {
	api, _, _, _ := miniAppFixtureAPI(t)
	now := time.Now().UTC()
	cases := []struct {
		name    string
		makeRaw func() string
		status  int
	}{
		{"tampered fields", func() string {
			v := miniAppFixtureValues(1001, now, "tamper")
			miniAppFixtureSign(v)
			v.Set("user", `{"id":1002}`)
			return v.Encode()
		}, 401},
		{"tampered signature field", func() string {
			v := miniAppFixtureValues(1001, now, "signature")
			miniAppFixtureSign(v)
			v.Set("signature", "modified")
			return v.Encode()
		}, 401},
		{"duplicate query parameter", func() string {
			return miniAppFixtureSign(miniAppFixtureValues(1001, now, "dup")) + "&user=%7B%22id%22%3A1001%7D"
		}, 401},
		{"malformed percent", func() string { return "auth_date=%xx" }, 401},
		{"empty", func() string { return "" }, 400},
		{"expired", func() string {
			return miniAppFixtureSign(miniAppFixtureValues(1001, now.Add(-6*time.Minute), "expired"))
		}, 401},
		{"future", func() string { return miniAppFixtureSign(miniAppFixtureValues(1001, now.Add(time.Minute), "future")) }, 401},
		{"missing user", func() string {
			v := miniAppFixtureValues(1001, now, "missing-user")
			v.Del("user")
			return miniAppFixtureSign(v)
		}, 401},
		{"duplicate signed user id", func() string {
			v := miniAppFixtureValues(1001, now, "dup-id")
			v.Set("user", `{"id":1001,"id":1002}`)
			return miniAppFixtureSign(v)
		}, 401},
		{"fractional id", func() string {
			v := miniAppFixtureValues(1001, now, "fraction")
			v.Set("user", `{"id":1001.5}`)
			return miniAppFixtureSign(v)
		}, 401},
		{"zero id", func() string { return miniAppFixtureSign(miniAppFixtureValues(0, now, "zero")) }, 401},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			miniAppResponse(t, miniAppRequest(api, "POST", miniAppJSON(c.makeRaw()), "https://neriva.test", "application/json", nil), c.status)
		})
	}
	raw := miniAppFixtureSign(miniAppFixtureValues(1001, now, "transport"))
	capability := miniAppRequest(api, "GET", nil, "", "", nil)
	miniAppResponse(t, capability, 200)
	var availability map[string]bool
	if json.Unmarshal(capability.Body.Bytes(), &availability) != nil || !availability["enabled"] || len(capability.Result().Cookies()) != 0 {
		t.Fatal("capability must be read-only and enabled")
	}
	miniAppResponse(t, miniAppRequest(api, "PUT", miniAppJSON(raw), "https://neriva.test", "application/json", nil), 405)
	// CORS wrapper rejects nonmatching origin before handler (no cookie).
	r := miniAppRequest(api, "POST", miniAppJSON(raw), "https://unrelated.test", "application/json", nil)
	if r.Code != 403 || len(r.Result().Cookies()) != 0 {
		t.Fatal("foreign origin accepted")
	}
	miniAppResponse(t, miniAppRequest(api, "POST", miniAppJSON(raw), "", "application/json", nil), 403)
	miniAppResponse(t, miniAppRequest(api, "POST", miniAppJSON(raw), "https://neriva.test", "text/plain", nil), 415)
	miniAppResponse(t, miniAppRequest(api, "POST", append([]byte(`{"init_data":"invalid","init_data":`), append(miniAppJSON(raw)[13:len(miniAppJSON(raw))-1], '}')...), "https://neriva.test", "application/json", nil), 400)
	miniAppResponse(t, miniAppRequest(api, "POST", []byte(`{"init_data":"invalid"}{}`), "https://neriva.test", "application/json", nil), 400)
	miniAppResponse(t, miniAppRequest(api, "POST", miniAppJSON(strings.Repeat("a", 16385)), "https://neriva.test", "application/json", nil), 413)
}

func TestMiniAppProofReplayPersistsAndConcurrentOnlyOne(t *testing.T) {
	api, store, path, _ := miniAppFixtureAPI(t)
	body := miniAppJSON(miniAppFixtureSign(miniAppFixtureValues(1001, time.Now(), "race")))
	var wg sync.WaitGroup
	codes := make(chan int, 4)
	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			codes <- miniAppRequest(api, "POST", body, "https://neriva.test", "application/json", nil).Code
		}()
	}
	wg.Wait()
	close(codes)
	var accepted, rejected int
	for code := range codes {
		switch code {
		case 200:
			accepted++
		case 409:
			rejected++
		default:
			t.Fatalf("unexpected concurrent status %d", code)
		}
	}
	if accepted != 1 || rejected != 3 {
		t.Fatalf("want one accepted & 3 replay rejects, got %d/%d", accepted, rejected)
	}
	if err := store.db.Close(); err != nil {
		t.Fatal(err)
	}
	reopened, err := newSQLiteStore(path, "")
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.db.Close()
	restarted := newWebAPI(api.cfg, &bot{cfg: api.cfg, store: reopened})
	miniAppResponse(t, miniAppRequest(restarted, "POST", body, "https://neriva.test", "application/json", nil), 409)
}

func TestMiniAppDefaultOffCapabilityAndPostDenied(t *testing.T) {
	api, _, _, _ := miniAppFixtureAPI(t)
	api.cfg.TelegramMiniAppEnabled = false
	rec := miniAppRequest(api, "GET", nil, "", "", nil)
	miniAppResponse(t, rec, 200)
	var availability map[string]bool
	if json.Unmarshal(rec.Body.Bytes(), &availability) != nil || availability["enabled"] || len(rec.Result().Cookies()) != 0 {
		t.Fatal("disabled Mini App should expose only false capability")
	}
	raw := miniAppFixtureSign(miniAppFixtureValues(1001, time.Now(), "disabled"))
	miniAppResponse(t, miniAppRequest(api, "POST", miniAppJSON(raw), "https://neriva.test", "application/json", nil), 503)
}
func TestMiniAppSortsSignedFieldsByKeyNotPair(t *testing.T) {
	api, _, _, _ := miniAppFixtureAPI(t)
	v := miniAppFixtureValues(1001, time.Now(), "prefix-key")
	v.Set("field", "first")
	v.Set("field0", "second")
	miniAppResponse(t, miniAppRequest(api, "POST", miniAppJSON(miniAppFixtureSign(v)), "https://neriva.test", "application/json", nil), 200)
}

func TestMiniAppRejectsUntrustedHostAndDuplicateCookie(t *testing.T) {
	api, _, _, cookie := miniAppFixtureAPI(t)
	api.allowAnyOrigin = true // Existing generic web CORS wildcard must not affect Mini App trust.
	body := miniAppJSON(miniAppFixtureSign(miniAppFixtureValues(1001, time.Now(), "host-cookie")))
	request := func(method, fullURL, origin string, duplicate bool) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, fullURL, bytes.NewReader(body))
		req.Header.Set("Origin", origin)
		req.Header.Set("X-Forwarded-Host", "neriva.test")
		req.Header.Set("Content-Type", "application/json")
		if duplicate {
			// Include the target identity first, then a conflicting browser account.
			signed := httptest.NewRecorder()
			api.setSessionCookie(signed, 1001)
			req.AddCookie(signed.Result().Cookies()[0])
			req.AddCookie(cookie)
		}
		mux := http.NewServeMux()
		api.register(mux)
		rec := httptest.NewRecorder()
		api.withCORS(mux).ServeHTTP(rec, req)
		return rec
	}
	evil := request("GET", "https://evil.test"+miniAppFixturePath, "https://evil.test", false)
	miniAppResponse(t, evil, 200)
	var capability map[string]bool
	if json.Unmarshal(evil.Body.Bytes(), &capability) != nil || capability["enabled"] {
		t.Fatal("untrusted host advertises login")
	}
	miniAppResponse(t, request("POST", "https://evil.test"+miniAppFixturePath, "https://evil.test", false), 403)
	miniAppResponse(t, request("POST", "https://neriva.test"+miniAppFixturePath, "https://neriva.test", true), 409)
	miniAppResponse(t, request("POST", "https://neriva.test"+miniAppFixturePath, "https://neriva.test", false), 200)
}

func TestMiniAppReplayCleanupNoTrafficEvenWhenDisabled(t *testing.T) {
	api, s, _, _ := miniAppFixtureAPI(t)
	api.cfg.TelegramMiniAppEnabled = false
	now := time.Now().UTC().Truncate(time.Second)
	digests := [][]byte{bytes.Repeat([]byte{1}, sha256.Size), bytes.Repeat([]byte{2}, sha256.Size), bytes.Repeat([]byte{3}, sha256.Size)}
	expiries := []time.Time{now.Add(-time.Second), now.Add(30 * time.Second), now.Add(2 * time.Minute)}
	for i, p := range digests {
		if _, err := s.db.Exec(`INSERT INTO telegram_miniapp_replay(proof,expires_at) VALUES(?,?)`, p, expiries[i].Unix()); err != nil {
			t.Fatal(err)
		}
	}
	count := func(proof []byte) int {
		t.Helper()
		var n int
		if err := s.db.QueryRow(`SELECT COUNT(*) FROM telegram_miniapp_replay WHERE proof=?`, proof).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	// Startup cleanup, no authenticated requests and explicitly disabled endpoint.
	noTicks := make(chan time.Time)
	close(noTicks)
	runTelegramMiniAppReplayCleanupLoop(context.Background(), s, noTicks, func() time.Time { return now })
	if count(digests[0]) != 0 || count(digests[1]) != 1 || count(digests[2]) != 1 {
		t.Fatal("startup cleanup did not remove only expired proofs")
	}
	// Drive one scheduled tick with a synthetic clock without any HTTP request.
	ticks := make(chan time.Time, 1)
	ticks <- now.Add(time.Minute)
	close(ticks)
	runTelegramMiniAppReplayCleanupLoop(context.Background(), s, ticks, func() time.Time { return now })
	if count(digests[1]) != 0 || count(digests[2]) != 1 {
		t.Fatal("periodic cleanup did not retain only nonexpired proofs")
	}
}
