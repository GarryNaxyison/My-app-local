package main

import (
	"net/http"
	"strconv"
	"time"
)

func (api *webAPI) isOwner(id int64) bool {
	return api != nil && id != 0 && api.cfg.OwnerID == strconv.FormatInt(id, 10)
}

type ownerDay struct {
	Date   string `json:"date"`
	New    int    `json:"new"`
	Events int    `json:"events"`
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
	now := time.Now().UTC()
	start := now.AddDate(0, 0, -6).Format(time.DateOnly)
	end := now.AddDate(0, 0, 1).Format(time.DateOnly)
	rows, err := store.db.QueryContext(r.Context(), `
 WITH RECURSIVE dates(d) AS (
 SELECT ?1 UNION ALL SELECT date(d,'+1 day') FROM dates WHERE date(d,'+1 day') < ?2
 ), registrations AS (
 SELECT substr(created_at,1,10) d,count(*) n FROM web_accounts
 WHERE created_at>=?1 AND created_at<?2 GROUP BY 1
 ), activity AS (
 SELECT substr(created_at,1,10) d,count(*) n FROM learning_events
 WHERE created_at>=?1 AND created_at<?2 GROUP BY 1
 )
 SELECT dates.d,coalesce(registrations.n,0),coalesce(activity.n,0),
 (SELECT count(*) FROM web_accounts),
 (SELECT count(*) FROM users),
 (SELECT count(*) FROM users WHERE plan IN ('premium','platinum') AND julianday(premium_until)>julianday(?3)),
 (SELECT count(DISTINCT telegram_id) FROM learning_events WHERE created_at>=?1 AND created_at<?2)
 FROM dates LEFT JOIN registrations USING(d) LEFT JOIN activity USING(d) ORDER BY dates.d`, start, end, formatDBTime(now))
	if err != nil {
		writeAPIError(w, 500, "Overview unavailable")
		return
	}
	defer rows.Close()
	var accounts, profiles, premium, active int
	days := make([]ownerDay, 0, 7)
	for rows.Next() {
		var day ownerDay
		if err := rows.Scan(&day.Date, &day.New, &day.Events, &accounts, &profiles, &premium, &active); err != nil {
			writeAPIError(w, 500, "Overview unavailable")
			return
		}
		days = append(days, day)
	}
	if rows.Err() != nil || len(days) != 7 {
		writeAPIError(w, 500, "Overview unavailable")
		return
	}
	writeJSON(w, 200, map[string]any{"accounts": accounts, "profiles": profiles, "premium": premium, "active": active, "days": days})
}
