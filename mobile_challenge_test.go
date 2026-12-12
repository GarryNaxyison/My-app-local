package main

import (
	"strings"
	"testing"
	"time"
)

func TestMobileChallengeHandoff(t *testing.T) {
	api, _, _ := newTestWebAPI(t)
	key := strings.Repeat("a", 32)
	call := func(id, token string, expected int) string {
		t.Helper()
		status, response := requestJSONRaw(t, api, nil, "POST", "/api/auth/mobile-challenge", map[string]string{"id": id, "token": token})
		if status != expected {
			t.Fatalf("status %d, want %d", status, expected)
		}
		result, _ := response["token"].(string)
		return result
	}
	call(key, "test", 404)
	api.cfg.WebTurnstileSiteKey = "public"
	api.cfg.WebTurnstileSecretKey = "test"
	call("short", "test", 400)
	call(key, strings.Repeat("x", 2049), 400)
	if call(key, "sample", 200) != "" || call(strings.Repeat("b", 32), "", 200) != "" {
		t.Fatal("unexpected disclosure")
	}
	if call(key, "", 200) != "sample" || call(key, "", 200) != "" {
		t.Fatal("expected one delivery")
	}
	api.mobileChallenges.entries[key] = mobileToken{token: "expired", until: time.Now().Add(-time.Minute)}
	if call(key, "", 200) != "" {
		t.Fatal("expired token returned")
	}
}
