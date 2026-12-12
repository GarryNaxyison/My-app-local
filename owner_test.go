package main

import (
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
