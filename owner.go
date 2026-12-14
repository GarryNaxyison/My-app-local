package main

import (
	"context"
	"database/sql"
	_ "embed"
	"net/http"
	"strconv"
	"strings"
	"time"
)

func (api *webAPI) isOwner(id int64) bool {
	return api != nil && id != 0 && api.cfg.OwnerID == strconv.FormatInt(id, 10)
}

type ownerDay struct {
	Active     int     `json:"active"`
	Payments   int     `json:"payments"`
	RubKopecks int64   `json:"rub_kopecks"`
	Stars      int64   `json:"stars"`
	AICalls    int     `json:"ai_calls"`
	AIPriced   int     `json:"ai_priced"`
	AICredits  float64 `json:"ai_credits"`
	Date       string  `json:"date"`
	New        int     `json:"new"`
	Events     int     `json:"events"`
}

func (api *webAPI) handleOwnerOverview(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", "GET")
		writeAPIError(w, 405, "GET required")
		return
	}
	id, ok := api.sessionUserID(r)
	if !ok {
		writeAPIError(w, 401, "Unauthorized")
		return
	}
	if !api.isOwner(id) {
		writeAPIError(w, 403, "Forbidden")
		return
	}
	store, ok := api.bot.store.(*sqliteStore)
	if !ok {
		writeAPIError(w, 503, "Overview unavailable")
		return
	}
	period := 7
	switch r.URL.Query().Get("days") {
	case "", "7":
	case "30":
		period = 30
	default:
		writeAPIError(w, 400, "Expected 7 or 30 days")
		return
	}
	now := time.Now().UTC()
	start := now.AddDate(0, 0, 1-period).Format(time.DateOnly)
	end := now.AddDate(0, 0, 1).Format(time.DateOnly)
	report, err := store.ownerReport(r.Context(), start, end, now)
	if err != nil || len(report.Days) != period {
		writeAPIError(w, 500, "Overview unavailable")
		return
	}
	report.TransferEnabled = api.cfg.PremiumTransferExperiment
	writeJSON(w, 200, report)
}

type ownerRetention struct {
	D1Base int `json:"d1_base"`
	D1     int `json:"d1"`
	D7Base int `json:"d7_base"`
	D7     int `json:"d7"`
}

//go:embed tools/premium-transfer.sql
var transferReportSQL string

type ownerTransfer struct {
	Shown      int     `json:"shown"`
	Clicked    int     `json:"clicked"`
	AfterClick int     `json:"after_click"`
	Variant    string  `json:"variant"`
	Learners   int     `json:"learners"`
	Purchasers int     `json:"purchasers"`
	Returns    int     `json:"day_seven_returns"`
	Retries    int     `json:"recorded_voice_retries"`
	Started    int     `json:"free_started"`
	Completed  int     `json:"free_completed"`
	Calls      int     `json:"voice_calls"`
	Priced     int     `json:"voice_priced"`
	Credits    float64 `json:"voice_credits"`
}

type travelCounts struct {
	TravelStarted   int `json:"travel_started"`
	TravelCompleted int `json:"travel_completed"`
	TravelReview    int `json:"travel_review"`
	TravelScene     int `json:"travel_scene"`
}
type androidRoutes struct {
	travelCounts
	Scenes map[string]int `json:"scenes"`
}

type ownerRoutes struct {
	travelCounts
	Android         androidRoutes  `json:"android"`
	LessonStarted   int            `json:"lesson_started"`
	LessonCompleted int            `json:"lesson_completed"`
	Scenes          map[string]int `json:"scenes"`
}

func readOwnerRoutes(ctx context.Context, tx *sql.Tx, start, end string) (ownerRoutes, error) {
	r := ownerRoutes{Scenes: map[string]int{}, Android: androidRoutes{Scenes: map[string]int{}}}
	read := func(surface string, counts *travelCounts, started, completed *int) error {
		return tx.QueryRowContext(ctx, `
 WITH attempts AS (
 SELECT telegram_id,attempt_id,
 min(julianday(created_at)) FILTER(WHERE stage='travel_started') ts,
 max(julianday(created_at)) FILTER(WHERE stage='travel_completed') tc,
 max(julianday(created_at)) FILTER(WHERE stage='travel_review') tr,
 max(julianday(created_at)) FILTER(WHERE stage='travel_scene') scene,
 min(julianday(created_at)) FILTER(WHERE stage='lesson_started') ls,
 max(julianday(created_at)) FILTER(WHERE stage='answer_checked') lc
 FROM learning_events
 WHERE created_at>=?1 AND created_at<?2 AND surface=?3 AND travel_pilot=1 AND attempt_id<>''
 AND stage IN ('travel_started','travel_completed','travel_review','travel_scene','lesson_started','answer_checked')
 GROUP BY telegram_id,attempt_id
 )
 SELECT count(DISTINCT telegram_id) FILTER(WHERE ts IS NOT NULL),
 count(DISTINCT telegram_id) FILTER(WHERE tc>=ts),
 count(DISTINCT telegram_id) FILTER(WHERE tc>=ts AND tr>=tc),
 count(DISTINCT telegram_id) FILTER(WHERE tc>=ts AND scene>=tc),
 count(DISTINCT telegram_id) FILTER(WHERE ls IS NOT NULL),
 count(DISTINCT telegram_id) FILTER(WHERE lc>=ls)
 FROM attempts`, start, end, surface).Scan(&counts.TravelStarted, &counts.TravelCompleted, &counts.TravelReview, &counts.TravelScene, started, completed)
	}
	if err := read("web", &r.travelCounts, &r.LessonStarted, &r.LessonCompleted); err != nil {
		return r, err
	}
	var unusedStarted, unusedCompleted int
	if err := read("android", &r.Android.travelCounts, &unusedStarted, &unusedCompleted); err != nil {
		return r, err
	}
	rows, err := tx.QueryContext(ctx, `SELECT surface,format,count(DISTINCT telegram_id) FROM learning_events
 WHERE created_at>=? AND created_at<? AND surface IN ('web','android') AND travel_pilot=1 AND stage='roleplay_selected'
 GROUP BY surface,format`, start, end)
	if err != nil {
		return r, err
	}
	defer rows.Close()
	for rows.Next() {
		var surface, topic string
		var learners int
		if err := rows.Scan(&surface, &topic, &learners); err != nil {
			return r, err
		}
		if surface == "android" {
			r.Android.Scenes[topic] = learners
		} else {
			r.Scenes[topic] = learners
		}
	}
	return r, rows.Err()
}

type ownerReport struct {
	Routes          ownerRoutes     `json:"routes"`
	TransferEnabled bool            `json:"premium_transfer_enabled"`
	Transfer        []ownerTransfer `json:"premium_transfer"`
	Accounts        int             `json:"accounts"`
	Profiles        int             `json:"profiles"`
	Premium         int             `json:"premium"`
	Active          int             `json:"active"`
	TrackingSince   string          `json:"tracking_since"`
	Days            []ownerDay      `json:"days"`
	Retention       ownerRetention  `json:"retention"`
}

func (s *sqliteStore) ownerReport(ctx context.Context, start, end string, now time.Time) (ownerReport, error) {
	var report ownerReport
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return report, err
	}
	defer tx.Rollback()
	err = tx.QueryRowContext(ctx, `
 SELECT (SELECT count(*) FROM web_accounts),
        (SELECT count(*) FROM users),
        (SELECT count(*) FROM users WHERE plan IN ('premium','platinum') AND julianday(premium_until)>julianday(?)),
        (SELECT count(DISTINCT telegram_id) FROM learning_events WHERE created_at>=? AND created_at<?),
        (SELECT applied_at FROM app_migrations WHERE migration_id='owner_metrics_v1')`,
		formatDBTime(now), start, end).Scan(&report.Accounts, &report.Profiles, &report.Premium, &report.Active, &report.TrackingSince)
	if err != nil {
		return report, err
	}

	// Find the first observed event across the full history before filtering the cohort.
	// Filter on the expected return date, so a weekly view can show D7 too.
	r := &report.Retention
	err = tx.QueryRowContext(ctx, `
 WITH first_day AS (
   SELECT telegram_id, substr(min(created_at),1,10) d FROM learning_events
   GROUP BY telegram_id HAVING min(created_at)>=date(?1,'-7 days') AND min(created_at)<?2
 ), visits AS (
   SELECT f.telegram_id, f.d,
     max(substr(e.created_at,1,10)=date(f.d,'+1 day')) AS next_day,
     max(substr(e.created_at,1,10)=date(f.d,'+7 days')) AS week_later
   FROM first_day f JOIN learning_events e ON e.telegram_id=f.telegram_id
   AND e.created_at>=f.d AND e.created_at<date(f.d,'+8 days')
   GROUP BY f.telegram_id,f.d
 )
 SELECT count(*) FILTER(WHERE date(d,'+1 day')>=?1 AND date(d,'+1 day')<?2),
        count(*) FILTER(WHERE date(d,'+1 day')>=?1 AND date(d,'+1 day')<?2 AND next_day),
        count(*) FILTER(WHERE date(d,'+7 days')>=?1 AND date(d,'+7 days')<?2),
        count(*) FILTER(WHERE date(d,'+7 days')>=?1 AND date(d,'+7 days')<?2 AND week_later)
 FROM visits`, start, now.Format(time.DateOnly)).Scan(&r.D1Base, &r.D1, &r.D7Base, &r.D7)
	if err != nil {
		return report, err
	}
	rows, err := tx.QueryContext(ctx, `
 WITH RECURSIVE dates(d) AS (
   SELECT ?1 UNION ALL SELECT date(d,'+1 day') FROM dates WHERE date(d,'+1 day') < ?2
 ), registrations AS (
   SELECT substr(created_at,1,10) d,count(*) n FROM web_accounts
   WHERE created_at>=?1 AND created_at<?2 GROUP BY 1
 ), activity AS (
   SELECT substr(created_at,1,10) d,count(*) n,count(DISTINCT telegram_id) active FROM learning_events
   WHERE created_at>=?1 AND created_at<?2 GROUP BY 1
 ), payments AS (
   SELECT day d,count(*) n,sum(amount) FILTER(WHERE currency='RUB') rub,
          sum(amount) FILTER(WHERE currency='XTR') stars
   FROM owner_payments WHERE day>=?1 AND day<?2 GROUP BY day
 )
 SELECT dates.d,coalesce(registrations.n,0),coalesce(activity.n,0),coalesce(activity.active,0),
        coalesce(payments.n,0),coalesce(payments.rub,0),coalesce(payments.stars,0),
        coalesce(ai.calls,0),coalesce(ai.priced,0),coalesce(ai.credits,0)
 FROM dates LEFT JOIN registrations USING(d) LEFT JOIN activity USING(d)
 LEFT JOIN payments USING(d) LEFT JOIN owner_ai_daily ai ON ai.day=dates.d
 ORDER BY dates.d`, start, end)
	if err != nil {
		return report, err
	}
	defer rows.Close()
	for rows.Next() {
		var d ownerDay
		if err := rows.Scan(&d.Date, &d.New, &d.Events, &d.Active, &d.Payments, &d.RubKopecks, &d.Stars, &d.AICalls, &d.AIPriced, &d.AICredits); err != nil {
			return report, err
		}
		report.Days = append(report.Days, d)
	}
	if err := rows.Err(); err != nil {
		return report, err
	}
	groups, err := tx.QueryContext(ctx, transferReportSQL, formatDBTime(now))
	if err != nil {
		return report, err
	}
	defer groups.Close()
	report.Transfer = []ownerTransfer{}
	for groups.Next() {
		var g ownerTransfer
		if err := groups.Scan(&g.Variant, &g.Learners, &g.Purchasers, &g.Returns, &g.Retries, &g.Started, &g.Completed, &g.Calls, &g.Priced, &g.Credits, &g.Shown, &g.Clicked, &g.AfterClick); err != nil {
			return report, err
		}
		g.Variant = strings.TrimPrefix(g.Variant, "premium_transfer_")
		report.Transfer = append(report.Transfer, g)
	}
	if err := groups.Err(); err != nil {
		return report, err
	}
	report.Routes, err = readOwnerRoutes(ctx, tx, start, end)
	return report, err
}
