package main

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestOwnerOverview(t *testing.T) {
	api, store, cookie := newTestWebAPI(t)
	const path = "/api/owner/overview"
	check := func(want int) map[string]any {
		t.Helper()
		status, data := requestJSONRaw(t, api, cookie, "GET", path, nil)
		if status != want {
			t.Fatalf("got %d want %d", status, want)
		}
		return data
	}
	check(403)
	api.cfg.OwnerID = "-43"
	check(403)
	api.cfg.OwnerID = "-42"
	if status, _ := requestJSONRaw(t, api, nil, "GET", path, nil); status != 401 {
		t.Fatal(status)
	}
	if status, _ := requestJSONRaw(t, api, cookie, "POST", path, nil); status != 405 {
		t.Fatal(status)
	}
	now := time.Now().UTC()
	for i, stamp := range []time.Time{now, now, now.AddDate(0, 0, -7)} {
		if _, err := store.db.Exec("INSERT INTO learning_events(telegram_id,event_id,stage,format,elapsed_ms,created_at) VALUES(-42,?,'lesson_started','text',0,?)", i, formatDBTime(stamp)); err != nil {
			t.Fatal(err)
		}
	}
	data := check(200)
	if data["premium_transfer_enabled"] != false || len(data["premium_transfer"].([]any)) != 0 {
		t.Fatal("unexpected default Premium experiment status")
	}
	api.cfg.PremiumTransferExperiment = true
	if check(200)["premium_transfer_enabled"] != true {
		t.Fatal("missing experiment status")
	}
	if data["accounts"] != 1.0 || data["active"] != 1.0 || data["premium"] != 0.0 {
		t.Fatal(data)
	}
	days := data["days"].([]any)
	if len(days) != 7 || days[6].(map[string]any)["events"] != 2.0 || days[6].(map[string]any)["new"] != 1.0 {
		t.Fatal(days)
	}
	if _, err := store.db.Exec("UPDATE users SET plan='premium',premium_until=?", formatDBTime(now.Add(time.Hour))); err != nil {
		t.Fatal(err)
	}
	if check(200)["premium"] != 1.0 {
		t.Fatal("missing premium")
	}
	cookie.Value += "x"
	check(401)
}

func TestOwnerMetrics(t *testing.T) {
	api, s, cookie := newTestWebAPI(t)
	api.cfg.OwnerID = "-42"
	const path = "/api/owner/overview?days="
	if status, _ := requestJSONRaw(t, api, cookie, "GET", path+"365", nil); status != 400 {
		t.Fatal(status)
	}
	now := time.Now().UTC()
	for id, offsets := range map[int][]int{1: {-12, -11, -5, -5}, 2: {-9, -7}, 3: {-7, 0}, 4: {-1, 0}, 5: {-36, -6}} {
		for i, d := range offsets {
			if _, err := s.db.Exec("INSERT INTO learning_events(telegram_id,event_id,stage,format,elapsed_ms,created_at) VALUES(?,?,'lesson_started','text',0,?)", id, i, formatDBTime(now.AddDate(0, 0, d))); err != nil {
				t.Fatal(err)
			}
		}
	}
	for i := 0; i < 2; i++ {
		recordOwnerPayment(s, "RUB", "invoice", 12345)
	}
	recordOwnerPayment(s, "XTR", "invoice", 14)
	recordOwnerPayment(s, "RUB", "", 2)
	recordOwnerPayment(s, "XTR", "bad", -1)
	for _, usage := range []string{`{"cost":0.01234567}`, `{"cost":0}`, `{}`, `{"cost":null}`} {
		client := newOpenRouterClient("test", "test", "", "", &http.Client{Transport: roundTripFunc(func(_ *http.Request) (*http.Response, error) {
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"choices":[{"message":{"content":"ok"}}],"usage":` + usage + `}`))}, nil
		})})
		client.metrics = s
		if _, err := client.complete(context.Background(), nil, 0.1, 80); err != nil {
			t.Fatal(err)
		}
	}
	status, data := requestJSONRaw(t, api, cookie, "GET", path+"30", nil)
	if status != 200 {
		t.Fatal(data)
	}
	days := data["days"].([]any)
	if len(days) != 30 {
		t.Fatal(len(days))
	}
	today := days[29].(map[string]any)
	if today["rub_kopecks"] != 12345.0 || today["stars"] != 14.0 || today["payments"] != 2.0 || today["active"] != 2.0 || today["ai_calls"] != 4.0 || today["ai_priced"] != 2.0 || today["ai_credits"] != 0.01234567 {
		t.Fatal(today)
	}
	retention := data["retention"].(map[string]any)
	if retention["d1_base"] != 3.0 || retention["d1"] != 1.0 || retention["d7_base"] != 3.0 || retention["d7"] != 1.0 {
		t.Fatal(retention)
	}
	_, week := requestJSONRaw(t, api, cookie, "GET", path+"7", nil)
	weekly := week["retention"].(map[string]any)
	if weekly["d7_base"] != 2.0 || weekly["d7"] != 1.0 {
		t.Fatal(weekly)
	}
	if data["tracking_since"] == "" {
		t.Fatal("missing tracking date")
	}
}
