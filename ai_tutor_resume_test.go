package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

const tutorResumePath = "/api/ai-tutor/session"

func newTutorResumeFixture(t *testing.T, premium bool) (*webAPI, *sqliteStore, *http.Cookie, aiTutorSessionRecord, aiTutorLessonRecord) {
	t.Helper()
	api, s, c := newTestWebAPI(t)
	if premium {
		grantTestPremium(t, s, -42)
	}
	u, _, err := s.getUser(-42)
	if err != nil {
		t.Fatal(err)
	}
	lesson := aiTutorLessonRecord{ID: "resume-fixture-lesson", LearningLanguage: "en", InterfaceLanguage: "ru", ExactLevel: u.Level, LevelBand: aiTutorLevelBand(u.Level), Status: aiTutorStatusApproved, Fingerprint: aiTutorFingerprintPrefix + "fixture", Theme: "travel", Payload: validAITutorLessonPayloadForTest()}
	if err := s.saveAITutorLesson(lesson); err != nil {
		t.Fatal(err)
	}
	row := aiTutorSessionRecord{ID: "resume-fixture-owned", TelegramID: -42, LessonID: lesson.ID, Surface: "web", CurrentStage: aiTutorStageRetell, Status: aiTutorSessionActive}
	if err := s.createAITutorSession(row); err != nil {
		t.Fatal(err)
	}
	return api, s, c, row, lesson
}

func tutorResumeErrorCode(out map[string]any) any {
	e, _ := out["error"].(map[string]any)
	return e["code"]
}

func TestTutorResumeQuerylessStoredFeedbackIsPassive(t *testing.T) {
	api, s, c, row, _ := newTutorResumeFixture(t, true)
	raw := `{"ok":false,"message":"Include the reason for the visit."}`
	if err := s.saveAITutorAnswer(aiTutorAnswerRecord{SessionID: row.ID, Stage: row.CurrentStage, FeedbackJSON: raw, Correct: false}); err != nil {
		t.Fatal(err)
	}
	// Any user update, session update, insert or review generation makes a passive read fail.
	for _, sql := range []string{
		"CREATE TRIGGER guard_user_update BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'read wrote user'); END",
		"CREATE TRIGGER guard_session_update BEFORE UPDATE ON ai_tutor_sessions BEGIN SELECT RAISE(ABORT,'read wrote session'); END",
		"CREATE TRIGGER guard_session_insert BEFORE INSERT ON ai_tutor_sessions BEGIN SELECT RAISE(ABORT,'read created session'); END",
		"CREATE TRIGGER guard_answer_update BEFORE UPDATE ON ai_tutor_answers BEGIN SELECT RAISE(ABORT,'read wrote answer'); END",
	} {
		if _, err := s.db.Exec(sql); err != nil {
			t.Fatal(err)
		}
	}
	for _, path := range []string{tutorResumePath, tutorResumePath + "?session_id=" + row.ID} {
		status, out := requestJSONRaw(t, api, c, http.MethodGet, path, nil)
		feedback, _ := out["feedback"].(map[string]any)
		session, _ := out["session"].(map[string]any)
		if status != 200 || session["ID"] != row.ID || out["current_stage"] != row.CurrentStage || out["feedback_stage"] != row.CurrentStage || feedback["ok"] != false || feedback["json"] != raw || feedback["message"] != "Include the reason for the visit." {
			t.Fatalf("%s: expected stored owned verdict, got status=%d body=%#v", path, status, out)
		}
	}
	mux := http.NewServeMux()
	api.register(mux)
	req := httptest.NewRequest(http.MethodGet, tutorResumePath, nil)
	req.AddCookie(c)
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, req)
	if w.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("resume response cacheable")
	}
}

func TestTutorResumePendingAndInvalidFeedbackIsNull(t *testing.T) {
	api, s, c, row, _ := newTutorResumeFixture(t, true)
	check := func() {
		status, out := requestJSONRaw(t, api, c, http.MethodGet, tutorResumePath, nil)
		if status != 200 || out["feedback"] != nil || out["feedback_stage"] != nil {
			t.Fatalf("invented verdict: status=%d body=%#v", status, out)
		}
	}
	check()
	for _, raw := range []string{`{"ok":false`, `{"message":"ungraded"}`, `{"ok":true,"correct":false}`, `{"ok":true}`} {
		if err := s.saveAITutorAnswer(aiTutorAnswerRecord{SessionID: row.ID, Stage: row.CurrentStage, FeedbackJSON: raw, Correct: false}); err != nil {
			t.Fatal(err)
		}
		check()
	}
}

func TestTutorResumeRestoresAcceptedPreviousStage(t *testing.T) {
	api, s, c, row, _ := newTutorResumeFixture(t, true)
	raw := `{"ok":true,"corrected_answer_target":"I went to the bank."}`
	if err := s.saveAITutorAnswer(aiTutorAnswerRecord{SessionID: row.ID, Stage: row.CurrentStage, FeedbackJSON: raw, Correct: true}); err != nil {
		t.Fatal(err)
	}
	next := aiTutorNextStage(row.CurrentStage)
	if err := s.updateAITutorSessionStage(row.ID, next, aiTutorSessionActive, ""); err != nil {
		t.Fatal(err)
	}
	status, out := requestJSONRaw(t, api, c, http.MethodGet, tutorResumePath, nil)
	f, _ := out["feedback"].(map[string]any)
	if status != 200 || out["current_stage"] != next || out["feedback_stage"] != row.CurrentStage || f["ok"] != true || f["json"] != raw {
		t.Fatalf("accepted prior verdict not restored: %d %#v", status, out)
	}
}

func TestTutorResumeNoActiveAndScope(t *testing.T) {
	for _, tc := range []struct{ name, sql string }{{"completed", "UPDATE ai_tutor_sessions SET status='complete',completed_at='2026-01-01T00:00:00Z'"}, {"other surface", "UPDATE ai_tutor_sessions SET surface='telegram'"}, {"other owner", "UPDATE ai_tutor_sessions SET telegram_id=-99"}, {"language", "UPDATE users SET learning_language='fr' WHERE telegram_id=-42"}, {"interface", "UPDATE users SET interface_language='en' WHERE telegram_id=-42"}, {"level", "UPDATE users SET level='C2' WHERE telegram_id=-42"}, {"focus", "UPDATE users SET learning_focus='quantumphysics' WHERE telegram_id=-42"}} {
		t.Run(tc.name, func(t *testing.T) {
			api, s, c, _, _ := newTutorResumeFixture(t, true)
			if _, err := s.db.Exec(tc.sql); err != nil {
				t.Fatal(err)
			}
			status, out := requestJSONRaw(t, api, c, http.MethodGet, tutorResumePath, nil)
			if status != 404 || tutorResumeErrorCode(out) != "tutor_session_unavailable" {
				t.Fatalf("incompatible active discovery: %d %#v", status, out)
			}
		})
	}
}

func TestTutorResumeDiscoveryStatusAndNoImplicitStart(t *testing.T) {
	api, s, c := newTestWebAPI(t)
	status, _ := requestJSONRaw(t, api, nil, http.MethodGet, tutorResumePath, nil)
	if status != 401 {
		t.Fatal(status)
	}
	status, out := requestJSONRaw(t, api, c, http.MethodGet, tutorResumePath, nil)
	if status != 402 || tutorResumeErrorCode(out) != "premium_required" {
		t.Fatal(status, out)
	}
	grantTestPremium(t, s, -42)
	status, out = requestJSONRaw(t, api, c, http.MethodGet, tutorResumePath, nil)
	if status != 404 || tutorResumeErrorCode(out) != "tutor_session_unavailable" {
		t.Fatal(status, out)
	}
	var count int
	if err := s.db.QueryRow("SELECT count(*) FROM ai_tutor_sessions").Scan(&count); err != nil || count != 0 {
		t.Fatal(count, err)
	}
	if _, err := s.db.Exec("DROP TABLE ai_tutor_sessions"); err != nil {
		t.Fatal(err)
	}
	status, out = requestJSONRaw(t, api, c, http.MethodGet, tutorResumePath, nil)
	if status != 503 || tutorResumeErrorCode(out) != "tutor_session_busy" {
		t.Fatal(status, out)
	}
}

// A newer lesson in a different focus cannot hide an otherwise eligible one.
func TestTutorResumeFindsOlderCompatibleFocus(t *testing.T) {
	api, s, c, row, lesson := newTutorResumeFixture(t, true)
	if _, err := s.db.Exec("UPDATE users SET learning_focus='travel' WHERE telegram_id=-42"); err != nil {
		t.Fatal(err)
	}
	other := lesson
	other.ID = "resume-unrelated-focus"
	other.Theme = "quantumphysics"
	other.Payload.Theme = "quantumphysics"
	other.Payload.Title = "quantumphysics"
	other.Payload.LessonGoal = "quantumphysics"
	other.Payload.Story.TitleInterface = "quantumphysics"
	other.Payload.Story.StoryTitle = "quantumphysics"
	if err := s.saveAITutorLesson(other); err != nil {
		t.Fatal(err)
	}
	if err := s.createAITutorSession(aiTutorSessionRecord{ID: "resume-newer-unrelated", TelegramID: -42, LessonID: other.ID, Surface: "web", CurrentStage: aiTutorStageRetell, Status: aiTutorSessionActive, StartedAt: "2099-01-01T00:00:00Z", UpdatedAt: "2099-01-01T00:00:00Z"}); err != nil {
		t.Fatal(err)
	}
	status, out := requestJSONRaw(t, api, c, http.MethodGet, tutorResumePath, nil)
	session, _ := out["session"].(map[string]any)
	if status != 200 || session["ID"] != row.ID {
		t.Fatalf("newer unmatched focus obscured compatible session: %d %#v", status, out)
	}
}

func TestTutorResumeExplicitIDAndQueryAliasesStayScoped(t *testing.T) {
	api, s, c, row, _ := newTutorResumeFixture(t, true)
	for _, path := range []string{tutorResumePath + "?", tutorResumePath + "?surface=web", tutorResumePath + "?session_id="} {
		status, out := requestJSONRaw(t, api, c, http.MethodGet, path, nil)
		if status != 404 || tutorResumeErrorCode(out) != "tutor_session_unavailable" {
			t.Fatalf("query alias discovered active lesson: %s %d", path, status)
		}
	}
	hash, err := hashWebPassword("synthetic-separate-account")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.createWebAccount(-77, "resume-other", hash); err != nil {
		t.Fatal(err)
	}
	if _, err = s.getOrCreateUser(-77, "resume-other"); err != nil {
		t.Fatal(err)
	}
	grantTestPremium(t, s, -77)
	w := httptest.NewRecorder()
	api.setSessionCookie(w, -77)
	cookies := w.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatal("missing separate synthetic cookie")
	}
	for _, path := range []string{tutorResumePath, tutorResumePath + "?session_id=" + row.ID} {
		status, out := requestJSONRaw(t, api, cookies[0], http.MethodGet, path, nil)
		if status != 404 || tutorResumeErrorCode(out) != "tutor_session_unavailable" {
			t.Fatalf("another account discovered session: %d", status)
		}
	}
}

func TestTutorResumeFeedbackStoreFailureIsNotEmptyDiscovery(t *testing.T) {
	api, s, c, _, _ := newTutorResumeFixture(t, true)
	if _, err := s.db.Exec("DROP TABLE ai_tutor_answers"); err != nil {
		t.Fatal(err)
	}
	status, out := requestJSONRaw(t, api, c, http.MethodGet, tutorResumePath, nil)
	if status != 503 || tutorResumeErrorCode(out) != "tutor_session_busy" {
		t.Fatalf("feedback read failure reported as absence: %d %#v", status, out)
	}
}

func TestTutorResumeCompletedExplicitReadNeverAdvertisesReward(t *testing.T) {
	api, s, c, row, _ := newTutorResumeFixture(t, true)
	if err := s.updateAITutorSessionStage(row.ID, aiTutorStageComplete, aiTutorSessionComplete, "2026-01-01T00:00:00Z"); err != nil {
		t.Fatal(err)
	}
	before, _, err := s.getUser(-42)
	if err != nil {
		t.Fatal(err)
	}
	status, out := requestJSONRaw(t, api, c, http.MethodGet, tutorResumePath+"?session_id="+row.ID, nil)
	if status != 200 || out["xp"] != nil || out["reward_xp"] != nil || out["reward_title"] != nil {
		t.Fatalf("completed passive read advertises a reward: %d %#v", status, out)
	}
	after, _, err := s.getUser(-42)
	if err != nil || after.XP != before.XP {
		t.Fatal("passive historical read altered XP")
	}
}

func TestTutorResumeAuthStoreUnavailableIsNotInvalidCredential(t *testing.T) {
	api, s, c, _, _ := newTutorResumeFixture(t, true)
	bad := *c
	bad.Value = c.Value + "x"
	status, _ := requestJSONRaw(t, api, &bad, http.MethodGet, tutorResumePath, nil)
	if status != 401 {
		t.Fatal(status)
	}
	if _, err := s.db.Exec("DROP TABLE web_accounts"); err != nil {
		t.Fatal(err)
	}
	status, out := requestJSONRaw(t, api, c, http.MethodGet, tutorResumePath, nil)
	if status != 503 || tutorResumeErrorCode(out) != "tutor_session_busy" {
		t.Fatalf("auth storage failure misclassified: %d %#v", status, out)
	}
}
