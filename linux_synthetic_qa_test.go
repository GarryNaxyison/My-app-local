package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Opt-in disposable cross-revision fixture. It starts the real HTTP handler and
// SQLite store, never production main, bot polling, scripts or network providers.
func TestLinuxSyntheticQA(t *testing.T) {
	phase := os.Getenv("NERIVA_LINUX_QA_PHASE")
	if phase == "" {
		t.Skip("opt-in cross-revision fixture, launched by synthetic Linux QA")
	}
	if phase != "seed" && phase != "upgrade" && phase != "rollback" && phase != "restart" {
		t.Fatal("invalid synthetic QA phase")
	}
	root := os.Getenv("NERIVA_LINUX_QA_DIR")
	if !filepath.IsAbs(root) || filepath.Base(root) == "." {
		t.Fatal("absolute synthetic directory required")
	}
	if marker, err := os.ReadFile(filepath.Join(root, ".neriva-synthetic-qa")); err != nil || string(marker) != "synthetic-only\n" {
		t.Fatal("synthetic QA directory marker required")
	}
	db := filepath.Join(root, "qa.sqlite")
	if _, err := os.Stat(db); (phase == "seed" && !os.IsNotExist(err)) || (phase != "seed" && err != nil) {
		t.Fatal("unexpected fixture database lifecycle")
	}
	store, err := newSQLiteStore(db, "", filepath.Join(root, "qa-tutor.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	defer store.aiTutorDB.Close()
	const password = "synthetic-fixture-password-only"
	if phase == "seed" {
		hash, err := hashWebPassword(password)
		if err != nil {
			t.Fatal(err)
		}
		for _, a := range []struct {
			id    int64
			login string
		}{{-42, "linuxqaowner"}, {-43, "linuxqaother"}} {
			if _, err := store.createWebAccount(a.id, a.login, hash); err != nil {
				t.Fatal(err)
			}
			if _, err := store.getOrCreateUser(a.id, a.login); err != nil {
				t.Fatal(err)
			}
		}
	}
	cfg := config{OwnerID: "-42", WebAPISessionSecret: "synthetic-fixture-signature-only-never-production"}
	b := &bot{cfg: cfg, store: store}
	server := httptest.NewServer(newWebhookHTTPServer(cfg, b).Handler)
	defer server.Close()
	makeClient := func() *http.Client {
		jar, err := cookiejar.New(nil)
		if err != nil {
			t.Fatal(err)
		}
		transport := &http.Transport{Proxy: nil}
		t.Cleanup(transport.CloseIdleConnections)
		return &http.Client{Jar: jar, Transport: transport, Timeout: 10 * time.Second}
	}
	request := func(client *http.Client, method, path string, body any, want int) map[string]any {
		t.Helper()
		var data []byte
		if body != nil {
			data, err = json.Marshal(body)
			if err != nil {
				t.Fatal(err)
			}
		}
		req, err := http.NewRequest(method, server.URL+path, bytes.NewReader(data))
		if err != nil {
			t.Fatal(err)
		}
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		res, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode != want {
			t.Fatalf("%s %s status=%d want=%d", method, path, res.StatusCode, want)
		}
		var result map[string]any
		if err := json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	guest, owner, other := makeClient(), makeClient(), makeClient()
	request(guest, "GET", "/api/owner/overview", nil, 401)
	request(owner, "POST", "/api/auth/login", map[string]string{"login": "linuxqaowner", "password": password}, 200)
	request(other, "POST", "/api/auth/login", map[string]string{"login": "linuxqaother", "password": password}, 200)
	request(owner, "GET", "/api/owner/overview?days=7", nil, 200)
	request(other, "GET", "/api/owner/overview?days=7", nil, 403)
	checkPhrases := func(client *http.Client, expected map[string]string) {
		t.Helper()
		result := request(client, "GET", "/api/phrasebook", nil, 200)
		items, _ := result["items"].([]any)
		if len(items) != len(expected) {
			t.Fatalf("phrasebook count %d want %d", len(items), len(expected))
		}
		for _, raw := range items {
			item, ok := raw.(map[string]any)
			if !ok {
				t.Fatal("unexpected phrase item")
			}
			phrase, _ := item["phrase"].(string)
			note, ok := expected[phrase]
			if !ok || item["note"] != note {
				t.Fatal("phrase/note isolation or persistence failed")
			}
		}
	}
	if phase == "seed" {
		request(owner, "POST", "/api/phrasebook", map[string]string{"phrase": "Synthetic owner baseline", "translation": "Fixture", "note": "Owner note"}, 200)
		request(other, "POST", "/api/phrasebook", map[string]string{"phrase": "Synthetic second account", "translation": "Fixture", "note": "Second note"}, 200)
	}
	expected := map[string]string{"Synthetic owner baseline": "Owner note"}
	if phase == "upgrade" {
		checkPhrases(owner, expected)
		request(owner, "POST", "/api/phrasebook", map[string]string{"phrase": "Synthetic candidate write", "translation": "Fixture", "note": "Candidate note"}, 200)
	}
	if phase != "seed" {
		expected["Synthetic candidate write"] = "Candidate note"
	}
	checkPhrases(owner, expected)
	checkPhrases(other, map[string]string{"Synthetic second account": "Second note"})
	t.Logf("synthetic phase %s: loopback handler, account isolation, owner authorization and persistent notes verified", phase)
}
