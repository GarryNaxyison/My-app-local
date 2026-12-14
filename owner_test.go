package main

import (
	"context"
	"fmt"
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

func TestOwnerAndroidLessons(t *testing.T) {
	api, _, cookie := newTestWebAPI(t)
	api.cfg.OwnerID = "-42"
	const a = "11111111-1111-4111-8111-111111111111"
	const b = "22222222-2222-4222-8222-222222222222"
	send := func(seq int, stage, attempt, format, owner string, want int) {
		t.Helper()
		status, _ := requestJSONRaw(t, api, cookie, "POST", "/api/android/lesson-events", map[string]any{
			"id": fmt.Sprintf("cccccccc-1111-4111-8111-%012d", seq), "stage": stage, "attempt_id": attempt, "format": format, "owner": owner,
		})
		if status != want {
			t.Fatalf("stage %s got %d want %d", stage, status, want)
		}
	}
	send(1, "lesson_started", "", "", "tester", 400)
	send(2, "travel_started", a, "", "tester", 400)
	send(3, "lesson_started", a, "", "other", 409)
	send(4, "lesson_started", a, "", "tester", 200)
	send(5, "answer_checked", a, "", "tester", 400)
	send(6, "answer_checked", b, "text", "tester", 200)
	check := func(want float64) {
		routes := requestJSON(t, api, cookie, "GET", "/api/owner/overview", nil)["routes"].(map[string]any)
		android := routes["android"].(map[string]any)
		if routes["lesson_started"] != 0.0 || android["lesson_started"] != 1.0 || android["lesson_completed"] != want || android["travel_started"] != 0.0 {
			t.Fatal(routes)
		}
	}
	check(0)
	send(7, "answer_checked", a, "text", "tester", 200)
	send(7, "answer_checked", a, "text", "tester", 200)
	check(1)
	send(8, "answer_checked", a, "voice", "tester", 200)
	check(1)
}

func TestOwnerAndroidCatalog(t *testing.T) {
	api, _, cookie := newTestWebAPI(t)
	api.cfg.OwnerID = "-42"
	send := func(seq int, topic, attempt string, want int) {
		t.Helper()
		status, _ := requestJSONRaw(t, api, cookie, "POST", "/api/android/travel-events", map[string]any{
			"id": fmt.Sprintf("bbbbbbbb-1111-4111-8111-%012d", seq), "owner": "tester",
			"attempt_id": attempt, "stage": "roleplay_selected", "format": topic,
		})
		if status != want {
			t.Fatalf("topic %q got %d want %d", topic, status, want)
		}
	}
	send(1, "free text", "", 400)
	send(2, "restaurant", "11111111-1111-4111-8111-111111111111", 400)
	send(3, "hotel", "", 200)
	send(4, "hotel", "", 200)
	send(5, "job-interview", "", 200)
	routes := requestJSON(t, api, cookie, "GET", "/api/owner/overview", nil)["routes"].(map[string]any)
	android := routes["android"].(map[string]any)
	topics := android["scenes"].(map[string]any)
	if len(topics) != 2 || topics["hotel"] != 1.0 || topics["job-interview"] != 1.0 || android["travel_started"] != 0.0 || len(routes["scenes"].(map[string]any)) != 0 {
		t.Fatal(routes)
	}
}

func TestOwnerAndroidTravel(t *testing.T) {
	api, _, cookie := newTestWebAPI(t)
	api.cfg.OwnerID = "-42"
	const attempt = "11111111-1111-4111-8111-111111111111"
	send := func(path, stage, owner string, seq, want int) {
		t.Helper()
		status, _ := requestJSONRaw(t, api, cookie, "POST", path, map[string]any{
			"id": fmt.Sprintf("aaaaaaaa-1111-4111-8111-%012d", seq), "attempt_id": attempt, "stage": stage, "owner": owner,
		})
		if status != want {
			t.Fatalf("%s status %d", stage, status)
		}
	}
	const path = "/api/android/travel-events"
	send(path, "lesson_started", "tester", 1, 400)
	send(path, "travel_started", "other", 2, 409)
	send(path, "travel_started", "tester", 3, 200)
	send("/api/learning-events", "travel_completed", "", 4, 200)
	read := func() map[string]any {
		routes := requestJSON(t, api, cookie, "GET", "/api/owner/overview", nil)["routes"].(map[string]any)
		if routes["travel_started"] != 0.0 || routes["travel_completed"] != 0.0 {
			t.Fatal(routes)
		}
		return routes["android"].(map[string]any)
	}
	if r := read(); r["travel_started"] != 1.0 || r["travel_completed"] != 0.0 {
		t.Fatal(r)
	}
	send(path, "travel_completed", "tester", 5, 200)
	send(path, "travel_completed", "tester", 5, 200)
	send(path, "travel_scene", "tester", 6, 200)
	send(path, "travel_review", "tester", 7, 200)
	for _, key := range []string{"travel_started", "travel_completed", "travel_scene", "travel_review"} {
		if read()[key] != 1.0 {
			t.Fatal(key)
		}
	}
}

func TestOwnerRouteEvents(t *testing.T) {
	api, s, cookie := newTestWebAPI(t)
	api.cfg.OwnerID = "-42"
	const a = "11111111-1111-4111-8111-111111111111"
	const b = "22222222-2222-4222-8222-222222222222"
	seq := 0
	send := func(stage, attempt, format string, want int) {
		t.Helper()
		seq++
		status, _ := requestJSONRaw(t, api, cookie, "POST", "/api/learning-events", map[string]any{"id": fmt.Sprintf("aaaaaaaa-1111-4111-8111-%012d", seq), "attempt_id": attempt, "stage": stage, "format": format})
		if status != want {
			t.Fatalf("%s: %d", stage, status)
		}
	}
	send("travel_started", "", "", 400)
	send("roleplay_selected", "", "private free text", 400)
	send("travel_started", a, "", 200)
	send("travel_completed", b, "", 200)
	send("lesson_started", a, "", 200)
	send("answer_checked", a, "text", 200)
	send("roleplay_selected", "", "hotel", 200)
	send("roleplay_selected", "", "hotel", 200)
	read := func() map[string]any {
		data := requestJSON(t, api, cookie, "GET", "/api/owner/overview", nil)
		routes, ok := data["routes"].(map[string]any)
		if !ok {
			t.Fatal("missing route report")
		}
		return routes
	}
	group := read()
	if group["travel_started"] != 1.0 || group["travel_completed"] != 0.0 || group["lesson_completed"] != 1.0 {
		t.Fatal(group)
	}
	send("travel_completed", a, "", 200)
	send("travel_completed", a, "", 200)
	send("travel_review", a, "", 200)
	send("travel_scene", a, "", 200)
	send("travel_started", b, "", 200)
	if err := s.setLearningLanguage(-42, "de"); err != nil {
		t.Fatal(err)
	}
	send("roleplay_selected", "", "bank", 200)
	group = read()
	scenes := group["scenes"].(map[string]any)
	if group["travel_started"] != 1.0 || group["travel_completed"] != 1.0 || group["travel_review"] != 1.0 || group["travel_scene"] != 1.0 || len(scenes) != 1 || scenes["hotel"] != 1.0 {
		t.Fatal(group)
	}
}

func TestOwnerRoutesPeriodAndIsolation(t *testing.T) {
	_, s, _ := newTestWebAPI(t)
	for _, event := range []struct {
		user       int
		stage, day string
	}{
		{1, "travel_started", "2026-12-01"}, {1, "travel_completed", "2026-12-02"},
		{2, "travel_started", "2026-12-02"}, {2, "travel_completed", "2026-12-04"},
		{3, "travel_completed", "2026-12-03"}, {4, "travel_started", "2026-12-02"},
		{5, "travel_completed", "2026-12-02"}, {5, "travel_started", "2026-12-03"},
	} {
		if _, err := s.db.Exec(`INSERT INTO learning_events(telegram_id,event_id,stage,format,elapsed_ms,created_at,travel_pilot,attempt_id)
 VALUES(?,?,?,'',0,?,1,'same')`, event.user, event.stage, event.stage, event.day); err != nil {
			t.Fatal(err)
		}
	}
	r, err := s.ownerReport(context.Background(), "2026-12-02", "2026-12-04", time.Now())
	if err != nil || r.Routes.TravelStarted != 3 || r.Routes.TravelCompleted != 0 {
		t.Fatalf("%+v %v", r.Routes, err)
	}
}
