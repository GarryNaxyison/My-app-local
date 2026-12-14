package main

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestPremiumTransferExperimentVariant(t *testing.T) {
	if got := premiumTransferVariant(false, false, 7); got != "" {
		t.Fatalf("disabled experiment assigned %q", got)
	}
	if got := premiumTransferVariant(true, true, 7); got != "" {
		t.Fatalf("paid account assigned %q", got)
	}
	groups := map[string]int{}
	for id := int64(-100); id <= 100; id++ {
		if id == 0 {
			continue
		}
		got := premiumTransferVariant(true, false, id)
		if got != premiumTransferVariant(true, false, id) {
			t.Fatalf("account %d changed variants", id)
		}
		groups[got]++
	}
	if len(groups) != 2 || groups["control"] < 60 || groups["offer"] < 60 {
		t.Fatalf("unexpected allocation: %v", groups)
	}
}

func TestPremiumTransferEnrollmentIsIdempotent(t *testing.T) {
	api, storage, _ := newTestWebAPI(t)
	user := userState{TelegramID: -42}
	now := time.Now()
	api.recordPremiumTransferEnrollment(context.Background(), user, now.Add(-time.Hour))
	api.cfg.PremiumTransferExperiment = true
	api.recordPremiumTransferEnrollment(context.Background(), user, now)
	api.recordPremiumTransferEnrollment(context.Background(), user, now.Add(time.Hour))
	var count int
	var enrolledAt string
	err := storage.db.QueryRow(`SELECT COUNT(*), COALESCE(MIN(created_at), '') FROM learning_events
		WHERE telegram_id=? AND event_id='premium-transfer-v1' AND stage=?`,
		user.TelegramID, "premium_transfer_"+premiumTransferVariant(true, false, user.TelegramID)).Scan(&count, &enrolledAt)
	if err != nil || count != 1 || enrolledAt != formatDBTime(now) {
		t.Fatalf("count=%d enrolled=%q error=%v", count, enrolledAt, err)
	}
}

func TestPremiumTransferPurchaseRequiresEnrollmentAndDeduplicates(t *testing.T) {
	api, storage, _ := newTestWebAPI(t)
	ctx := context.Background()
	user := userState{TelegramID: -42}
	now := time.Now()
	recordPremiumTransferPurchase(ctx, storage, user.TelegramID, now.Add(-time.Hour))
	api.cfg.PremiumTransferExperiment = true
	api.recordPremiumTransferEnrollment(ctx, user, now)
	purchasedAt := now.Add(time.Hour)
	recordPremiumTransferPurchase(ctx, storage, user.TelegramID, purchasedAt)
	recordPremiumTransferPurchase(ctx, storage, user.TelegramID, now.Add(2*time.Hour))
	var count int
	var first string
	err := storage.db.QueryRow(`SELECT COUNT(*), COALESCE(MIN(created_at), '') FROM learning_events
		WHERE telegram_id=? AND stage='premium_transfer_purchased'`, user.TelegramID).Scan(&count, &first)
	if err != nil || count != 1 || first != formatDBTime(purchasedAt) {
		t.Fatalf("count=%d first purchase=%q error=%v", count, first, err)
	}
}

func TestPremiumTransferOwnerOutcomes(t *testing.T) {
	api, s, _ := newTestWebAPI(t)
	ctx := context.Background()
	now := time.Now().UTC()
	api.cfg.PremiumTransferExperiment = true
	user := userState{TelegramID: -42}
	api.recordPremiumTransferEnrollment(ctx, user, now.Add(-time.Hour))
	api.recordPremiumTransferEnrollment(ctx, userState{TelegramID: -44}, now.Add(time.Hour))
	if err := s.saveLesson(-42, "sample"); err != nil {
		t.Fatal(err)
	}
	if err := s.completeLesson(-42); err != nil {
		t.Fatal(err)
	}
	if err := s.completeLesson(-42); err != nil {
		t.Fatal(err)
	}
	c := openRouterClient{metrics: s}
	c.recordUsage(voiceUsageContext(ctx, -42), &routerUsage{Cost: []byte("0.25")})
	c.recordUsage(voiceUsageContext(ctx, -42), nil)
	c.recordUsage(ctx, &routerUsage{Cost: []byte("3")})
	c.recordUsage(voiceUsageContext(ctx, 99), nil)
	recordPremiumTransferPurchase(ctx, s, -42, now)
	s.recordTransferOutcome(-42, now.Add(7*24*time.Hour), transferDelta{Calls: 1, Priced: 1, Credits: 9})
	report, err := s.ownerReport(ctx, "2026-01-01", "2026-01-08", now.Add(8*24*time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	if len(report.Transfer) != 1 {
		t.Fatalf("unexpected groups: %+v", report.Transfer)
	}
	g := report.Transfer[0]
	if g.Learners != 1 || g.Purchasers != 1 || g.Started != 1 || g.Completed != 1 || g.Calls != 2 || g.Priced != 1 || g.Credits != 0.25 {
		t.Fatalf("unexpected metrics: %+v", g)
	}
	var n int
	if err := s.db.QueryRow("SELECT COUNT(*) FROM premium_transfer_outcomes").Scan(&n); err != nil || n != 1 {
		t.Fatalf("rows=%d err=%v", n, err)
	}
}

func TestTransferFreeLessonEligibility(t *testing.T) {
	api, s, _ := newTestWebAPI(t)
	now := time.Now().UTC()
	api.cfg.PremiumTransferExperiment = true
	if err := s.saveLesson(-42, "started before enrollment"); err != nil {
		t.Fatal(err)
	}
	api.recordPremiumTransferEnrollment(context.Background(), userState{TelegramID: -42}, now)
	if err := s.completeLesson(-42); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec("UPDATE users SET plan='premium',premium_until=? WHERE telegram_id=-42", formatDBTime(now.Add(time.Hour))); err != nil {
		t.Fatal(err)
	}
	if err := s.saveLesson(-42, "paid"); err != nil {
		t.Fatal(err)
	}
	if err := s.completeLesson(-42); err != nil {
		t.Fatal(err)
	}
	s.recordTransferOutcome(-42, now.Add(7*24*time.Hour), transferDelta{Started: 1})
	var started, completed int
	if err := s.db.QueryRow("SELECT free_started,free_completed FROM premium_transfer_outcomes WHERE telegram_id=-42").Scan(&started, &completed); err != nil || started != 0 || completed != 0 {
		t.Fatalf("ineligible lesson counted: %d %d %v", started, completed, err)
	}
}

func TestTransferVoiceUsageIncludesPricedUnusableAudioResponse(t *testing.T) {
	api, s, _ := newTestWebAPI(t)
	api.cfg.PremiumTransferExperiment = true
	user := userState{TelegramID: -42}
	ctx := context.Background()
	api.recordPremiumTransferEnrollment(ctx, user, time.Now().Add(-time.Minute))
	client := newOpenRouterClient("test", "test", "", "", &http.Client{Transport: roundTripFunc(func(_ *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"choices":[{"message":{"content":"invalid"}}],"usage":{"cost":0.002}}`))}, nil
	})})
	client.metrics = s
	api.bot.openrouter = client
	api.bot.assessPronunciationFromAudio(ctx, user, []byte("sample"), "wav", "hello", pronunciationModeExact)
	var credits float64
	if err := s.db.QueryRow("SELECT voice_credits FROM premium_transfer_outcomes WHERE telegram_id=-42").Scan(&credits); err != nil || credits != 0.002 {
		t.Fatalf("cost=%v err=%v", credits, err)
	}
}

func TestPremiumTransferOfferEvents(t *testing.T) {
	api, s, cookie := newTestWebAPI(t)
	send := func(stage string, stored bool) {
		t.Helper()
		status, data := requestJSONRaw(t, api, cookie, "POST", "/api/learning-events", map[string]any{"id": "11111111-1111-1111-1111-111111111111", "stage": stage})
		if status != 200 || data["stored"] != stored {
			t.Fatalf("stage=%s status=%d response=%v", stage, status, data)
		}
	}
	const shown = "premium_transfer_shown"
	const clicked = "premium_transfer_clicked"
	api.cfg.PremiumTransferExperiment = true
	send(shown, false)
	start := time.Now().UTC().Add(-time.Hour)
	if _, err := s.db.Exec("INSERT INTO learning_events(telegram_id,event_id,stage,format,elapsed_ms,created_at) VALUES(-42,'premium-transfer-v1','premium_transfer_control','',0,?)", formatDBTime(start)); err != nil {
		t.Fatal(err)
	}
	send(clicked, false)
	if _, err := s.db.Exec("UPDATE learning_events SET stage='premium_transfer_offer' WHERE event_id='premium-transfer-v1'"); err != nil {
		t.Fatal(err)
	}
	api.cfg.PremiumTransferExperiment = false
	send(shown, false)
	api.cfg.PremiumTransferExperiment = true
	setStart := func(t0 time.Time) {
		t.Helper()
		if _, err := s.db.Exec("UPDATE learning_events SET created_at=? WHERE event_id='premium-transfer-v1'", formatDBTime(t0)); err != nil {
			t.Fatal(err)
		}
	}
	setStart(start.Add(-7 * 24 * time.Hour))
	send(shown, false)
	setStart(start)
	if _, err := s.db.Exec("UPDATE users SET plan='premium',premium_until=? WHERE telegram_id=-42", formatDBTime(time.Now().Add(time.Hour))); err != nil {
		t.Fatal(err)
	}
	send(shown, false)
	if _, err := s.db.Exec("UPDATE users SET plan='free',premium_until='' WHERE telegram_id=-42"); err != nil {
		t.Fatal(err)
	}
	send(shown, true)
	send(shown, false)
	send(clicked, true)
	send(clicked, false)
	recordPremiumTransferPurchase(context.Background(), s, -42, start.Add(2*time.Hour))
	report, err := s.ownerReport(context.Background(), "2026-01-01", "2026-01-08", start.Add(8*24*time.Hour))
	if err != nil || len(report.Transfer) != 1 {
		t.Fatalf("report=%+v err=%v", report, err)
	}
	g := report.Transfer[0]
	if g.Shown != 1 || g.Clicked != 1 || g.AfterClick != 1 {
		t.Fatalf("unexpected group: %+v", g)
	}
}
