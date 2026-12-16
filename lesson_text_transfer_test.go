package main

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestLessonTextTransferRequiresAcceptedOptInAndKeepsLegacyQueue(t *testing.T) {
	api, s, session := newTestWebAPI(t)
	fixture := ordinaryLessonTextRetryFixture()
	attempt := seedOrdinaryLessonTextRetry(t, s, -42, "en", "ru", fixture, api.sessionSecret)
	first := ordinaryLessonTextRetryFromReplay(t, api, session, attempt, fixture.Transcript)
	challenge := first["text_retry"].(map[string]any)["challenge_id"]
	p1 := map[string]any{"source_lesson_attempt_id": attempt, "challenge_id": challenge, "text": "Yesterday, I went home."}
	cap := "?cap=lesson-text-transfer-v1"
	runP1 := func(query string) map[string]any {
		code, body := requestJSONRaw(t, api, session, http.MethodPost, "/api/lesson/text-retry"+query, p1)
		if code != http.StatusOK {
			t.Fatalf("ordinary P1 check failed: %d %#v", code, body)
		}
		return body
	}
	if body := runP1(cap); body["outcome"] != "accepted" || body["transfer_enrollment"] != nil {
		t.Fatalf("disabled experiment changed P1: %#v", body)
	}
	api.cfg.LessonTextTransferExperiment = true
	if body := runP1(""); body["transfer_enrollment"] != nil {
		t.Fatalf("old P1 client got new metadata: %#v", body)
	}
	p1["text"] = "I went to work yesterday."
	if body := runP1(cap); body["outcome"] != "not_checked" || body["transfer_enrollment"] != nil {
		t.Fatalf("unchecked answer yielded an enrollment proof: %#v", body)
	}
	p1["text"] = "Yesterday, I went home."
	body := runP1(cap)
	proposal, ok := body["transfer_enrollment"].(map[string]any)
	if !ok || proposal["enrollment_proof"] == nil || proposal["origin_review_id"] == nil {
		t.Fatalf("accepted P1 did not offer opt-in for exact saved correction: %#v", body)
	}
	code, before := requestJSONRaw(t, api, session, http.MethodGet, "/api/learning-reviews", nil)
	if code != http.StatusOK {
		t.Fatal("legacy queue failed")
	}
	code, enrollment := requestJSONRaw(t, api, session, http.MethodPost, "/api/lesson/text-transfer/enroll"+cap, map[string]any{
		"origin_review_id": proposal["origin_review_id"], "enrollment_proof": proposal["enrollment_proof"],
	})
	if code != http.StatusOK || enrollment["status"] != "scheduled" || enrollment["due_at"] == nil {
		t.Fatalf("enrollment failed: %d %#v", code, enrollment)
	}
	code, after := requestJSONRaw(t, api, session, http.MethodGet, "/api/learning-reviews"+cap, nil)
	if code != http.StatusOK || len(before["items"].([]any)) != 1 || len(after["items"].([]any)) != 1 {
		t.Fatalf("enrollment added or removed a legacy item: %#v -> %#v", before, after)
	}
	rowBefore, rowAfter := before["items"].([]any)[0].(map[string]any), after["items"].([]any)[0].(map[string]any)
	if rowAfter["id"] != rowBefore["id"] || rowAfter["due_at"] != rowBefore["due_at"] || rowAfter["status"] != rowBefore["status"] || rowAfter["text_transfer"] != nil {
		t.Fatalf("enrollment changed legacy row or revealed upcoming P2: %#v -> %#v", rowBefore, rowAfter)
	}
}

func TestLessonTextTransferDueActionAndCanonicalReplay(t *testing.T) {
	api, s, cookie := newTestWebAPI(t)
	api.cfg.LessonTextTransferExperiment = true
	fixture := ordinaryLessonTextRetryFixture()
	attempt := seedOrdinaryLessonTextRetry(t, s, -42, "en", "ru", fixture, api.sessionSecret)
	query := httptest.NewRequest(http.MethodGet, "/api/learning-reviews?cap=lesson-text-transfer-v1", nil)
	query.AddCookie(cookie)
	actor, ok := api.lessonTextTransferActor(query, -42)
	if !ok {
		t.Fatal("fixture has no authenticated identity")
	}
	now := time.Now().UTC()
	source, err := s.readOrdinaryLessonTextRetry(-42, attempt, now)
	if err != nil {
		t.Fatal(err)
	}
	origin, ok := source.retryCorrection()
	if !ok {
		t.Fatal("fixture not checkable")
	}
	originID := mistakeLearningReviewID(origin)
	key := lessonTextTransferRecordID(origin)
	enrollment := lessonTextTransferEnrollmentToken(actor, source, origin)
	due, err := s.enrollLessonTextTransfer(actor, originID, enrollment, now)
	if err != nil || !due.Equal(now.Add(24*time.Hour)) {
		t.Fatalf("wrong first enrollment: %v %v", due, err)
	}
	again, err := s.enrollLessonTextTransfer(actor, originID, enrollment, now.Add(time.Second))
	if err != nil || !again.Equal(due) {
		t.Fatalf("duplicate enrollment moved the review: %v %v", again, err)
	}
	// Backdate only the test marker to exercise the real due API and retry.
	due = now.Add(-time.Hour)
	if _, err := s.db.Exec("UPDATE mistake_transfers SET corrected_at=? WHERE telegram_id=-42 AND review_id=?", formatDBTime(due.Add(-24*time.Hour)), key); err != nil {
		t.Fatal(err)
	}
	user, err := s.getOrCreateUser(-42, "tester")
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name string
		at   time.Time
		cap  string
		flag bool
		want bool
	}{
		{"one nanosecond before", due.Add(-time.Nanosecond), "?cap=lesson-text-transfer-v1", true, false},
		{"exact due instant", due, "?cap=lesson-text-transfer-v1", true, true},
		{"one nanosecond after", due.Add(time.Nanosecond), "?cap=lesson-text-transfer-v1", true, true},
		{"flag off despite capability", due, "?cap=lesson-text-transfer-v1", false, false},
		{"old client", due, "", true, false},
		{"unknown capability", due, "?cap=lesson-text-transfer-v0", true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			items, err := listLearningReviews(s, user, tc.at)
			if err != nil || len(items) != 1 {
				t.Fatalf("lost origin review: %#v (%v)", items, err)
			}
			prev := items[0]
			req := httptest.NewRequest(http.MethodGet, "/api/learning-reviews"+tc.cap, nil)
			req.AddCookie(cookie)
			api.cfg.LessonTextTransferExperiment = tc.flag
			attached := api.attachLessonTextTransferActions(req, user, items, tc.at)
			if attached != tc.want || (items[0].TextTransfer != nil) != tc.want {
				t.Fatalf("wrong optional action at %s: %#v", tc.at, items)
			}
			current := items[0]
			current.TextTransfer = nil
			if current != prev {
				t.Fatalf("legacy item changed: %#v vs %#v", current, prev)
			}
		})
	}
	api.cfg.LessonTextTransferExperiment = true
	code, queue := requestJSONRaw(t, api, cookie, http.MethodGet, "/api/learning-reviews?cap=lesson-text-transfer-v1", nil)
	if code != http.StatusOK {
		t.Fatal("due queue failed")
	}
	row := queue["items"].([]any)[0].(map[string]any)
	action := row["text_transfer"].(map[string]any)
	if row["id"] != originID || action["challenge_id"] == key || !strings.Contains(action["instruction"].(string), "музей") {
		t.Fatalf("public action leaked marker or wrong instruction: %#v", row)
	}
	req := map[string]any{"origin_review_id": row["id"], "challenge_id": action["challenge_id"], "text": "I went to the museum on Monday."}
	check := func(wantStatus int, wantOutcome string) map[string]any {
		t.Helper()
		code, body := requestJSONRaw(t, api, cookie, http.MethodPost, "/api/lesson/text-transfer/check?cap=lesson-text-transfer-v1", req)
		if code != wantStatus || (wantOutcome != "" && body["outcome"] != wantOutcome) || body["user"] != nil || body["xp"] != nil {
			t.Fatalf("wrong P2 check: %d %#v", code, body)
		}
		return body
	}
	stale := time.Now().UTC().Add(-16 * time.Minute)
	expired := lessonTextTransferActionToken(actor, originID, lessonTextTransferVersion(origin), "ru", formatDBTime(due.Add(-24*time.Hour)), stale.Unix())
	req["challenge_id"] = expired.encode()
	check(http.StatusConflict, "")
	req["challenge_id"] = action["challenge_id"]
	if err := s.setLearningLanguage(-42, "de"); err != nil {
		t.Fatal(err)
	}
	check(http.StatusConflict, "")
	if err := s.setLearningLanguage(-42, "en"); err != nil {
		t.Fatal(err)
	}
	req["origin_review_id"] = "mistake:" + strings.Repeat("e", 64)
	check(http.StatusConflict, "")
	req["origin_review_id"] = row["id"]
	for _, wrong := range []string{"I went home yesterday.", "I goed to the museum on Monday.", "I went to the museum on Tuesday.", "I went to the zoo on Monday."} {
		req["text"] = wrong
		check(http.StatusOK, "not_checked")
	}
	// An unrecognized but possibly valid paraphrase is not marked wrong.
	req["text"] = "I paid a visit to the museum on Monday."
	check(http.StatusOK, "not_checked")
	before, _, err := s.getUser(-42)
	if err != nil {
		t.Fatal(err)
	}
	req["text"] = "On Monday, I went to a museum."
	first := check(http.StatusOK, "accepted")
	req["text"] = "I went to the museum on Monday."
	replay := check(http.StatusOK, "accepted")
	if !reflect.DeepEqual(first, replay) {
		t.Fatalf("canonical accepted replay changed: %#v vs %#v", first, replay)
	}
	req["text"] = "I went to the zoo on Monday."
	check(http.StatusConflict, "")
	after, _, err := s.getUser(-42)
	// The origin is the one state change here, asserted separately below.
	before.Mistakes, after.Mistakes = nil, nil
	if err != nil || !reflect.DeepEqual(before, after) {
		t.Fatalf("transfer modified lesson/reward/date/reminder state: %v", err)
	}
	if present, err := s.lessonTextTransferOriginPresent(-42, origin); err != nil || present {
		t.Fatalf("accepted transfer didn't consume exact origin: %v", err)
	}
	marker, err := sqliteLessonTextTransferMarker(s.db, -42, key)
	if err != nil || parseDBTime(marker.CompletedAt).IsZero() || !parseDBTime(marker.CorrectedAt).Equal(due.Add(-24*time.Hour)) {
		t.Fatalf("unexpected marker or non-timestamp data: %#v %v", marker, err)
	}
	for _, language := range []string{"en", lessonTextTransferLanguage} {
		stats, err := s.mistakeTransferProgress(-42, language, now.Add(8*24*time.Hour))
		if err != nil || stats != (mistakeTransferProgress{}) {
			t.Fatalf("P2 polluted cohort/legacy progress: %#v %v", stats, err)
		}
	}
	if found, err := s.finishMistakeTransfer(-42, lessonTextTransferLanguage, key); err != nil || found {
		t.Fatalf("reserved marker is completable by old id-only method: %v", err)
	}
}

func TestLessonTextTransferEnrollmentRejectsOtherAccountStaleReceiptAndReplacedOrigin(t *testing.T) {
	api, s, cookie := newTestWebAPI(t)
	api.cfg.LessonTextTransferExperiment = true
	fixture := ordinaryLessonTextRetryFixture()
	attempt := seedOrdinaryLessonTextRetry(t, s, -42, "en", "ru", fixture, api.sessionSecret)
	first := ordinaryLessonTextRetryFromReplay(t, api, cookie, attempt, fixture.Transcript)
	p1 := map[string]any{"source_lesson_attempt_id": attempt, "challenge_id": first["text_retry"].(map[string]any)["challenge_id"], "text": "I went home yesterday."}
	_, accepted := requestJSONRaw(t, api, cookie, http.MethodPost, "/api/lesson/text-retry?cap=lesson-text-transfer-v1", p1)
	proposal := accepted["transfer_enrollment"].(map[string]any)
	body := func() map[string]any {
		return map[string]any{"origin_review_id": proposal["origin_review_id"], "enrollment_proof": proposal["enrollment_proof"]}
	}
	assertReject := func(c *http.Cookie, path string, body any, status int) {
		t.Helper()
		code, res := requestJSONRaw(t, api, c, http.MethodPost, path, body)
		if code != status || res["status"] != nil {
			t.Fatalf("unsupported opt-in changed storage: %d %#v", code, res)
		}
	}
	endpoint := "/api/lesson/text-transfer/enroll?cap=lesson-text-transfer-v1"
	assertReject(nil, endpoint, body(), http.StatusUnauthorized)
	assertReject(cookie, "/api/lesson/text-transfer/enroll", body(), http.StatusNotFound)
	detached := body()
	delete(detached, "enrollment_proof")
	assertReject(cookie, endpoint, detached, http.StatusConflict)
	fake := body()
	fake["enrollment_proof"] = p1["challenge_id"] // Purpose-separated from P1 credentials.
	assertReject(cookie, endpoint, fake, http.StatusConflict)

	hash, err := hashWebPassword("synthetic-second-profile")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.createWebAccount(-43, "another-fixture", hash); err != nil {
		t.Fatal(err)
	}
	other := httptest.NewRecorder()
	api.setSessionCookie(other, -43)
	assertReject(other.Result().Cookies()[0], endpoint, body(), http.StatusConflict)
	if _, err := s.db.Exec("UPDATE mistakes SET explanation='replacement version' WHERE telegram_id=-42"); err != nil {
		t.Fatal(err)
	}
	assertReject(cookie, endpoint, body(), http.StatusConflict)
	_, sameP1 := requestJSONRaw(t, api, cookie, http.MethodPost, "/api/lesson/text-retry?cap=lesson-text-transfer-v1", p1)
	if sameP1["outcome"] != "accepted" || sameP1["transfer_enrollment"] != nil {
		t.Fatalf("P1 should still work but cannot enroll a replaced version: %#v", sameP1)
	}
	if _, err := s.db.Exec("UPDATE ordinary_lesson_receipts SET expires_at=? WHERE telegram_id=-42", time.Now().Unix()-1); err != nil {
		t.Fatal(err)
	}
	assertReject(cookie, endpoint, body(), http.StatusConflict)
	var count int
	if err := s.db.QueryRow("SELECT count(*) FROM mistake_transfers").Scan(&count); err != nil || count != 0 {
		t.Fatalf("rejected opt-ins left records: %d %v", count, err)
	}
}

func TestLessonTextTransferLegacyRepairWinsAcrossStores(t *testing.T) {
	for _, backend := range []string{"sqlite", "json"} {
		t.Run(backend, func(t *testing.T) {
			s, typed, actor, origin, now, due, marker := seedLessonTextTransferStores(t, backend)
			id, key := mistakeLearningReviewID(origin), lessonTextTransferRecordID(origin)
			proof := lessonTextTransferActionToken(actor, id, lessonTextTransferVersion(origin), "ru", marker, due.Add(5*time.Minute).Unix())
			mode := modeWebMistakePrefix + id
			if err := s.setMode(actor.id, mode); err != nil {
				t.Fatal(err)
			}
			if result, err := typed.checkLessonTextTransfer(actor, id, proof, "I went to the museum on Monday.", due); err != nil || result.Outcome != "" {
				t.Fatalf("P2 interfered with active legacy review: %#v %v", result, err)
			}
			previous, err := s.getOrCreateUser(actor.id, "tester")
			if err != nil {
				t.Fatal(err)
			}
			if ok, err := s.completeMistakeReview(actor.id, mode, origin); err != nil || !ok {
				t.Fatalf("legacy review could not finish: %t %v", ok, err)
			}
			after, err := s.getOrCreateUser(actor.id, "tester")
			if err != nil || after.XP != previous.XP+mistakeReviewXP {
				t.Fatalf("legacy action did not reward as before: %v", err)
			}
			if result, err := typed.checkLessonTextTransfer(actor, id, proof, "I went to the museum on Monday.", due); err != nil || result.Outcome != "" {
				t.Fatalf("superseded origin still graded: %#v %v", result, err)
			}
			if found, err := s.finishMistakeTransfer(actor.id, "en", id); err != nil || !found {
				t.Fatalf("old transfer action no longer works normally: %v", err)
			}
			if found, err := s.finishMistakeTransfer(actor.id, lessonTextTransferLanguage, key); err != nil || found {
				t.Fatalf("new marker was completable by legacy ID: %v", err)
			}
			stats, err := s.mistakeTransferProgress(actor.id, "en", now.Add(8*24*time.Hour))
			if err != nil || stats.EligibleCorrections != 1 || stats.Completed != 1 || stats.CompletedWithin7Days != 1 {
				t.Fatalf("legacy measurements changed: %#v %v", stats, err)
			}
			markers, err := typed.listLessonTextTransferMarkers(actor.id)
			if err != nil || markers[key].CorrectedAt != marker || markers[key].CompletedAt != "" {
				t.Fatalf("legacy result was attributed to P2: %#v %v", markers, err)
			}
		})
	}
}

func seedLessonTextTransferStores(t *testing.T, backend string) (store, lessonTextTransferStorage, lessonTextTransferActor, mistakeEntry, time.Time, time.Time, string) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "synthetic-p2.data")
	var s store
	var err error
	if backend == "sqlite" {
		s, err = newSQLiteStore(path, "")
		if err == nil {
			sql := s.(*sqliteStore)
			t.Cleanup(func() { _ = sql.db.Close() })
		}
	} else {
		s, err = newJSONStore(path)
	}
	if err != nil {
		t.Fatal(err)
	}
	actor := lessonTextTransferActor{74, "synthetic-p2-cookie", []byte("synthetic-p2-key")}
	if _, err := s.getOrCreateUser(actor.id, "tester"); err != nil {
		t.Fatal(err)
	}
	fixture := ordinaryLessonTextRetryFixture()
	attempt := seedOrdinaryLessonTextRetry(t, s, actor.id, "en", "ru", fixture, actor.secret)
	now := time.Now().UTC()
	source, err := s.(ordinaryLessonTextRetryReader).readOrdinaryLessonTextRetry(actor.id, attempt, now)
	if err != nil {
		t.Fatal(err)
	}
	origin, ok := source.retryCorrection()
	if !ok {
		t.Fatal("fixture was not a supported correction")
	}
	typed := s.(lessonTextTransferStorage)
	proof := lessonTextTransferEnrollmentToken(actor, source, origin)
	due, err := typed.enrollLessonTextTransfer(actor, mistakeLearningReviewID(origin), proof, now)
	if err != nil || !due.Equal(now.Add(24*time.Hour)) {
		t.Fatalf("fixture failed to enroll: %v %v", due, err)
	}
	return s, typed, actor, origin, now, due, formatDBTime(now)
}

func TestLessonTextTransferAtomicRollbackAndConcurrentReplayAcrossStores(t *testing.T) {
	for _, backend := range []string{"sqlite", "json"} {
		t.Run(backend, func(t *testing.T) {
			s, typed, actor, origin, _, due, stamp := seedLessonTextTransferStores(t, backend)
			id, key := mistakeLearningReviewID(origin), lessonTextTransferRecordID(origin)
			proof := lessonTextTransferActionToken(actor, id, lessonTextTransferVersion(origin), "ru", stamp, due.Add(5*time.Minute).Unix())
			if result, err := typed.checkLessonTextTransfer(actor, id, proof, "I went to the museum on Monday.", due.Add(-time.Nanosecond)); err != nil || result.Outcome != "" {
				t.Fatalf("accepted before due: %#v %v", result, err)
			}
			var recoverWrite func()
			switch s := s.(type) {
			case *sqliteStore:
				if _, err := s.db.Exec(`CREATE TRIGGER synthetic_p2_failure BEFORE UPDATE OF completed_at ON mistake_transfers
					BEGIN SELECT RAISE(ABORT, 'synthetic rollback'); END`); err != nil {
					t.Fatal(err)
				}
				recoverWrite = func() {
					if _, err := s.db.Exec("DROP TRIGGER synthetic_p2_failure"); err != nil {
						t.Fatal(err)
					}
				}
			case *jsonStore:
				path := s.path
				s.path = filepath.Join(t.TempDir(), "missing", "synthetic-p2.json")
				recoverWrite = func() { s.path = path }
			}
			if result, err := typed.checkLessonTextTransfer(actor, id, proof, "I went to the museum on Monday.", due); err == nil || result.Outcome != "" {
				t.Fatalf("storage failure incorrectly accepted: %#v %v", result, err)
			}
			recoverWrite()
			if present, err := typed.lessonTextTransferOriginPresent(actor.id, origin); err != nil || !present {
				t.Fatalf("rollback lost exact mistake: %v", err)
			}
			pending, err := typed.listLessonTextTransferMarkers(actor.id)
			if err != nil || pending[key].CorrectedAt != stamp || pending[key].CompletedAt != "" {
				t.Fatalf("rollback left a completion: %#v %v", pending, err)
			}
			var audit func()
			if s, ok := s.(*sqliteStore); ok {
				if _, err := s.db.Exec(`CREATE TABLE synthetic_p2_count(n INTEGER NOT NULL);
					 CREATE TRIGGER synthetic_p2_mark AFTER UPDATE OF completed_at ON mistake_transfers
					 BEGIN INSERT INTO synthetic_p2_count(n) VALUES(1); END`); err != nil {
					t.Fatal(err)
				}
				audit = func() {
					var count int
					if err := s.db.QueryRow("SELECT count(*) FROM synthetic_p2_count").Scan(&count); err != nil || count != 1 {
						t.Fatalf("expected one actual completion write: %d %v", count, err)
					}
				}
			}
			type outcome struct {
				result lessonTextTransferResult
				err    error
			}
			results := make(chan outcome, 2)
			start := make(chan struct{})
			for _, answer := range []string{"I went to the museum on Monday.", "On Monday I went to a museum."} {
				go func(text string) {
					<-start
					result, err := typed.checkLessonTextTransfer(actor, id, proof, text, due)
					results <- outcome{result, err}
				}(answer)
			}
			close(start)
			first, second := <-results, <-results
			if first.err != nil || second.err != nil || first.result.Outcome != "accepted" || first.result != second.result {
				t.Fatalf("concurrent receipt is not idempotent: %#v %#v", first, second)
			}
			if audit != nil {
				audit()
			}
			if present, err := typed.lessonTextTransferOriginPresent(actor.id, origin); err != nil || present {
				t.Fatalf("atomic acceptance did not consume the origin: %v", err)
			}
			if result, err := typed.checkLessonTextTransfer(actor, id, proof, "I went to the museum on Monday.", due.Add(5*time.Minute)); err != nil || result.Outcome != "" {
				t.Fatalf("expired acceptance proof replayed: %#v %v", result, err)
			}
			if js, ok := s.(*jsonStore); ok {
				reopened, err := newJSONStore(js.path)
				if err != nil {
					t.Fatal(err)
				}
				result, err := reopened.checkLessonTextTransfer(actor, id, proof, "I went to the museum on Monday.", due.Add(time.Second))
				if err != nil || result.Outcome != "accepted" {
					t.Fatalf("JSON receipt did not survive reopen: %#v %v", result, err)
				}
			}
		})
	}
}

func TestLessonTextTransferTombstoneBlocksStaleSQLiteSnapshotWithoutDeletingNewVersion(t *testing.T) {
	base, typed, actor, origin, _, due, stamp := seedLessonTextTransferStores(t, "sqlite")
	s := base.(*sqliteStore)
	stale, _, err := s.getUser(actor.id)
	if err != nil {
		t.Fatal(err)
	}
	originID := mistakeLearningReviewID(origin)
	proof := lessonTextTransferActionToken(actor, originID, lessonTextTransferVersion(origin), "ru", stamp, due.Add(5*time.Minute).Unix())
	if result, err := typed.checkLessonTextTransfer(actor, originID, proof, "I went to the museum on Monday.", due); err != nil || result.Outcome != "accepted" {
		t.Fatalf("test precondition: P2 did not complete: %#v %v", result, err)
	}
	// A legacy snapshot writer has no capability/flag, but it must not resurrect
	// the consumed version even if a later deployment turns the experiment off.
	if err := s.saveUser(stale); err != nil {
		t.Fatal(err)
	}
	after, _, err := s.getUser(actor.id)
	if err != nil {
		t.Fatal(err)
	}
	items, err := listLearningReviews(s, after, due)
	if err != nil || len(items) != 0 || after.XP != stale.XP {
		t.Fatalf("stale snapshot recreated a generic XP-bearing review: %#v %v", items, err)
	}
	mode := modeWebMistakePrefix + originID
	if err := s.setMode(actor.id, mode); err != nil {
		t.Fatal(err)
	}
	if ok, err := s.completeMistakeReview(actor.id, mode, origin); err != nil || ok {
		t.Fatalf("legacy review could complete the consumed version: %t %v", ok, err)
	}
	newer := origin
	newer.AddedAt = due.Add(time.Second)
	if err := s.addMistakes(actor.id, "en", []mistakeEntry{newer}); err != nil {
		t.Fatal(err)
	}
	if err := s.saveUser(stale); err != nil {
		t.Fatal(err)
	}
	after, _, err = s.getUser(actor.id)
	if err != nil {
		t.Fatal(err)
	}
	if len(after.Mistakes) != 1 || !lessonTextTransferOriginMatches(after.Mistakes[0], newer) ||
		lessonTextTransferOriginMatches(after.Mistakes[0], origin) || after.XP != stale.XP {
		t.Fatalf("stale legacy snapshot overwrote a newer correction: %#v", after.Mistakes)
	}
}

func TestLessonTextTransferTombstoneBlocksExactLegacyInsertionAcrossStores(t *testing.T) {
	for _, backend := range []string{"sqlite", "json"} {
		t.Run(backend, func(t *testing.T) {
			s, typed, actor, origin, _, due, stamp := seedLessonTextTransferStores(t, backend)
			originID := mistakeLearningReviewID(origin)
			proof := lessonTextTransferActionToken(actor, originID, lessonTextTransferVersion(origin), "ru", stamp, due.Add(5*time.Minute).Unix())
			if result, err := typed.checkLessonTextTransfer(actor, originID, proof, "I went to the museum on Monday.", due); err != nil || result.Outcome != "accepted" {
				t.Fatalf("fixture transfer failed: %#v %v", result, err)
			}
			if err := s.addMistakes(actor.id, "en", []mistakeEntry{origin}); err != nil {
				t.Fatal(err)
			}
			if present, err := typed.lessonTextTransferOriginPresent(actor.id, origin); err != nil || present {
				t.Fatalf("stale insert restored exact version: %v", err)
			}
			if err := s.saveLesson(actor.id, "A synthetic lesson completed elsewhere"); err != nil {
				t.Fatal(err)
			}
			snapshot, err := s.getOrCreateUser(actor.id, "tester")
			if err != nil {
				t.Fatal(err)
			}
			if err := s.completeWebLesson(snapshot, false, []mistakeEntry{origin}, nil); err != nil {
				t.Fatal(err)
			}
			if present, err := typed.lessonTextTransferOriginPresent(actor.id, origin); err != nil || present {
				t.Fatalf("ordinary completion restored consumed version: %v", err)
			}
			newer := origin
			newer.AddedAt = due.Add(time.Second)
			if err := s.addMistakes(actor.id, "en", []mistakeEntry{newer}); err != nil {
				t.Fatal(err)
			}
			if present, err := typed.lessonTextTransferOriginPresent(actor.id, newer); err != nil || !present {
				t.Fatalf("tombstone blocked genuine new version: %v", err)
			}
		})
	}
}

func TestLessonTextTransferAccountDeletionRemovesOnlyThatProfilesMarker(t *testing.T) {
	api, s, cookie := newTestWebAPI(t)
	api.cfg.LessonTextTransferExperiment = true
	fixture := ordinaryLessonTextRetryFixture()
	attempt := seedOrdinaryLessonTextRetry(t, s, -42, "en", "ru", fixture, api.sessionSecret)
	now := time.Now().UTC()
	source, err := s.readOrdinaryLessonTextRetry(-42, attempt, now)
	if err != nil {
		t.Fatal(err)
	}
	origin, ok := source.retryCorrection()
	if !ok {
		t.Fatal("test origin unavailable")
	}
	actor := lessonTextTransferActor{-42, cookie.Value, api.sessionSecret}
	token := lessonTextTransferEnrollmentToken(actor, source, origin)
	if due, err := s.enrollLessonTextTransfer(actor, mistakeLearningReviewID(origin), token, now); err != nil || due.IsZero() {
		t.Fatalf("could not enroll fixture: %v", err)
	}
	key := lessonTextTransferRecordID(origin)
	if _, err := s.db.Exec(`INSERT INTO mistake_transfers(telegram_id,review_id,language,corrected_at) VALUES(-43,?,?,?)`,
		key, lessonTextTransferLanguage, formatDBTime(now)); err != nil {
		t.Fatal(err)
	}
	// Account deletion also removes reserved rows when the experiment is disabled.
	api.cfg.LessonTextTransferExperiment = false
	status, body := requestJSONRaw(t, api, cookie, http.MethodPost, "/api/auth/delete-account", map[string]any{"current_password": "strong-password"})
	if status != http.StatusOK || body["ok"] != true {
		t.Fatalf("fixture account not deleted: %d %#v", status, body)
	}
	for id, expected := range map[int64]int{-42: 0, -43: 1} {
		var count int
		if err := s.db.QueryRow("SELECT count(*) FROM mistake_transfers WHERE telegram_id=? AND review_id=?", id, key).Scan(&count); err != nil || count != expected {
			t.Fatalf("wrong marker count after account deletion: %d %v", count, err)
		}
	}
}

func TestLessonTextTransferLegacyOfflineRejectsReservedMarkerOnly(t *testing.T) {
	api, s, cookie := newTestWebAPI(t)
	internal := lessonTextTransferPrefix + strings.Repeat("a", 64)
	status, _ := requestJSONRaw(t, api, cookie, http.MethodPost, "/api/offline-reviews", map[string]any{"card_ids": []string{internal}})
	if status != http.StatusBadRequest {
		t.Fatalf("legacy offline sync treated a reserved key as its own card: %d", status)
	}
	status, body := requestJSONRaw(t, api, cookie, http.MethodPost, "/api/offline-reviews", map[string]any{"card_ids": []string{"legacy:practice-card"}})
	if status != http.StatusOK || body["synced"] != float64(1) {
		t.Fatalf("unrelated legacy offline card changed behavior: %d %#v", status, body)
	}
	var count int
	if err := s.db.QueryRow("SELECT count(*) FROM offline_reviews WHERE telegram_id=-42 AND card_id=?", internal).Scan(&count); err != nil || count != 0 {
		t.Fatalf("reserved key persisted through legacy offline sync: %d %v", count, err)
	}
}
