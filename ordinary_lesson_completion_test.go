package main

import (
	"errors"
	"io"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestOrdinaryLessonCompletionCommitsOnlyOnceAcrossStores(t *testing.T) {
	builders := map[string]func(*testing.T) store{
		"sqlite": func(t *testing.T) store {
			s, err := newSQLiteStore(filepath.Join(t.TempDir(), "lesson.sqlite"), "")
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = s.db.Close() })
			return s
		},
		"json": func(t *testing.T) store {
			s, err := newJSONStore(filepath.Join(t.TempDir(), "lesson.json"))
			if err != nil {
				t.Fatal(err)
			}
			return s
		},
	}
	for kind, build := range builders {
		t.Run(kind, func(t *testing.T) {
			s := build(t)
			const id = 730
			if _, err := s.extendPremium(id, "test-payment", time.Hour, "premium"); err != nil {
				t.Fatal(err)
			}
			if err := s.saveLesson(id, "Answer a short synthetic exercise."); err != nil {
				t.Fatal(err)
			}
			before, err := s.getOrCreateUser(id, "example")
			if err != nil {
				t.Fatal(err)
			}
			entries := []mistakeEntry{{Word: "a example", Correction: "an example", AddedAt: time.Now().UTC()}}
			finished := make(chan error, 2)
			start := make(chan struct{})
			for i := 0; i < 2; i++ {
				go func() {
					<-start
					finished <- s.completeWebLesson(before, true, entries, nil)
				}()
			}
			close(start)
			wins := 0
			for i := 0; i < 2; i++ {
				err := <-finished
				switch {
				case err == nil:
					wins++
				case errors.Is(err, errOrdinaryLessonChanged):
				default:
					t.Fatalf("complete: %v", err)
				}
			}
			if wins != 1 {
				t.Fatalf("completed answers = %d, want 1", wins)
			}
			after, err := s.getOrCreateUser(id, "example")
			if err != nil {
				t.Fatal(err)
			}
			if after.LessonCount != before.LessonCount+1 || after.LessonsToday != before.LessonsToday+1 ||
				after.VoiceCount != before.VoiceCount+1 || after.VoiceToday != before.VoiceToday+1 ||
				after.XP != before.XP+23 || after.LastLessonPrompt != "" || len(after.Mistakes) != 1 {
				t.Fatalf("lesson, quota, XP, or correction not committed exactly once")
			}
			habit := after.HabitLog[localDateForUser(after, time.Now())]
			if habit.Lessons != after.LessonsToday || habit.Voice != after.VoiceToday {
				t.Fatalf("daily habit did not reflect committed lesson")
			}

			// A newly assigned lesson can use the same wording, but cannot be
			// consumed by an old in-flight result.
			if err := s.saveLesson(id, before.LastLessonPrompt); err != nil {
				t.Fatal(err)
			}
			if err := s.completeWebLesson(before, false, nil, nil); !errors.Is(err, errOrdinaryLessonChanged) {
				t.Fatalf("late completion after next task = %v, want stale state", err)
			}
			remaining, err := s.getOrCreateUser(id, "example")
			if err != nil || remaining.LastLessonPrompt != before.LastLessonPrompt || remaining.XP != after.XP {
				t.Fatalf("late completion changed new assignment: %v", err)
			}
		})
	}
}

func TestOrdinaryLessonCompletionRollsBackOnCorrectionStorageFailure(t *testing.T) {
	s, err := newSQLiteStore(filepath.Join(t.TempDir(), "lesson.sqlite"), "")
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	const id = 731
	if err := s.saveLesson(id, "A synthetic task."); err != nil {
		t.Fatal(err)
	}
	before, err := s.getOrCreateUser(id, "example")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec(`CREATE TRIGGER fail_fixture_mistake BEFORE INSERT ON mistakes
		BEGIN SELECT RAISE(ABORT,'synthetic storage failure'); END`); err != nil {
		t.Fatal(err)
	}
	entry := mistakeEntry{Word: "a other", Correction: "another", AddedAt: time.Now().UTC()}
	if err := s.completeWebLesson(before, false, []mistakeEntry{entry}, nil); err == nil {
		t.Fatal("expected a failed commit")
	}
	after, err := s.getOrCreateUser(id, "example")
	if err != nil || after.LastLessonPrompt != before.LastLessonPrompt || after.XP != before.XP ||
		after.LessonCount != before.LessonCount || len(after.Mistakes) != 0 {
		t.Fatalf("failed write partially completed lesson: %v", err)
	}
}

func TestWebOrdinaryLessonCanRetryAfterFeedbackFailure(t *testing.T) {
	api, s, cookie := newTestWebAPI(t)
	if err := s.saveLesson(-42, "Write one synthetic sentence."); err != nil {
		t.Fatal(err)
	}
	before, err := s.getOrCreateUser(-42, "tester")
	if err != nil {
		t.Fatal(err)
	}
	api.bot.openrouter = newOpenRouterClient("fixture", "test", "http://localhost", "test", &http.Client{
		Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			return nil, errors.New("synthetic connectivity failure")
		}),
	})
	status, _ := requestJSONRaw(t, api, cookie, http.MethodPost, "/api/lesson/answer", map[string]any{"text": "A short example."})
	if status != http.StatusBadGateway {
		t.Fatalf("failed check returned %d, want 502", status)
	}
	after, err := s.getOrCreateUser(-42, "tester")
	if err != nil || after.LastLessonPrompt != before.LastLessonPrompt || after.XP != before.XP ||
		after.LessonCount != before.LessonCount || after.VoiceToday != before.VoiceToday {
		t.Fatalf("failed check consumed a reward or an assignment: %v", err)
	}
	api.bot.openrouter = newOpenRouterClient("fixture", "test", "http://localhost", "test", &http.Client{
		Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			result := "Check done.\n" + mistakesSentinel + "\n" +
				`[{"word":"a example","correction":"an example","explanation":"Use an before a vowel sound."}]`
			return &http.Response{
				StatusCode: http.StatusOK,
				Header:     make(http.Header),
				Body:       io.NopCloser(strings.NewReader(`{"choices":[{"message":{"content":` + strconv.Quote(result) + `}}]}`)),
			}, nil
		}),
	})
	answer := requestJSON(t, api, cookie, http.MethodPost, "/api/lesson/answer", map[string]any{"text": "A short example."})
	if answer["feedback"] != "Check done." {
		t.Fatalf("missing feedback on retry: %#v", answer["feedback"])
	}
	next, err := s.getOrCreateUser(-42, "tester")
	if err != nil || next.LastLessonPrompt != "" || next.XP != before.XP+20 || next.LessonCount != before.LessonCount+1 {
		t.Fatalf("retry did not complete exactly once: %v", err)
	}
	queue := requestJSON(t, api, cookie, http.MethodGet, "/api/learning-reviews", nil)
	items, ok := queue["items"].([]any)
	if !ok || len(items) != 1 {
		t.Fatalf("ordinary lesson correction did not reach the shared queue: %#v", queue)
	}
	item := items[0].(map[string]any)
	if item["source"] != "mistake" || item["status"] != "due" || item["title"] != "a example" {
		t.Fatalf("unexpected review card: %#v", item)
	}
	id := item["id"]
	requestJSON(t, api, cookie, http.MethodPost, "/api/mistakes/practice/start", map[string]any{"review_id": id})
	review := requestJSON(t, api, cookie, http.MethodPost, "/api/mistakes/practice/answer",
		map[string]any{"review_id": id, "text": "an example"})
	if review["correct"] != true {
		t.Fatalf("expected a successful review: %#v", review)
	}
	queue = requestJSON(t, api, cookie, http.MethodGet, "/api/learning-reviews", nil)
	if items, ok := queue["items"].([]any); !ok || len(items) != 0 {
		t.Fatalf("corrected lesson mistake remained queued: %#v", queue)
	}
}

func TestOrdinaryLessonCompletionRechecksCurrentVoiceBudget(t *testing.T) {
	s, err := newSQLiteStore(filepath.Join(t.TempDir(), "lesson.sqlite"), "")
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	const id = 732
	if _, err := s.extendPremium(id, "test-payment", time.Hour, "premium"); err != nil {
		t.Fatal(err)
	}
	if err := s.saveLesson(id, "A short exercise with audio."); err != nil {
		t.Fatal(err)
	}
	before, err := s.getOrCreateUser(id, "example")
	if err != nil {
		t.Fatal(err)
	}
	limit := voiceLimitFor(before)
	if _, err := s.db.Exec("UPDATE users SET voice_today=? WHERE telegram_id=?", limit, id); err != nil {
		t.Fatal(err)
	}
	if err := s.completeWebLesson(before, true, nil, nil); !errors.Is(err, errOrdinaryLessonChanged) {
		t.Fatalf("expected recheck after the allowance changed, got %v", err)
	}
	after, err := s.getOrCreateUser(id, "example")
	if err != nil || after.LastLessonPrompt != before.LastLessonPrompt || after.XP != before.XP ||
		after.LessonCount != before.LessonCount || after.VoiceToday != limit {
		t.Fatalf("a rejected voice check consumed activity or a lesson: %v", err)
	}
}
