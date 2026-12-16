package main

import (
	"context"
	"fmt"
	"reflect"
	"sort"
	"strings"
	"testing"
	"time"
)

// Synthetic, version-controlled fixtures. The answer labels are hand-authored;
// the recorded checker replies exercise the parser, not a live model.
type stage2aTextCase struct {
	name, stage, answer, feedback, correction string
	accepted, valid                           bool
}

var stage2aTextCases = []stage2aTextCase{
	{"correct-time", aiTutorStageQuestion1, "It left at nine in the morning.", `{"ok":true,"message":"Время названо верно."}`, "", true, true},
	{"acceptable-paraphrase", aiTutorStageQuestion1, "The train departed at 9 a.m.", `{"correct":true,"message":"Утреннее время передано верно."}`, "", true, true},
	{"short-valid-comprehension", aiTutorStageQuestion1, "Around nine that morning.", `{"ok":true,"correct":true,"message":"Короткого ответа достаточно."}`, "", true, true},
	{"wrong-time", aiTutorStageQuestion1, "It left at nine in the evening.", `{"ok":false,"feedback_interface":"В тексте поезд отправился утром.","corrected_answer_target":"It left at nine in the morning."}`, "It left at nine in the morning.", false, true},
	{"wrong-source-facts", aiTutorStageRetell, "Mia flew to York. She left at nine in the morning.", `{"ok":false,"feedback_interface":"В пересказе заменён вид транспорта.","corrected_answer_target":"Mia took the train to York."}`, "Mia took the train to York.", false, true},
	{"wrong-form-right-intent", aiTutorStageProduction, "Yesterday I take a bus to the museum. It left at eight.", `{"ok":false,"feedback_interface":"После Yesterday здесь нужна прошедшая форма take.","corrected_version_target":"Yesterday I took a bus to the museum."}`, "Yesterday I took a bus to the museum.", false, true},
	{"right-form-missing-goal", aiTutorStageProduction, "Yesterday I took a bus to the museum. The ride was short.", `{"ok":false,"feedback_interface":"Не указано время отправления. Не придумывайте время за ученика."}`, "", false, true},
	{"source-copy-is-not-transfer", aiTutorStageProduction, "Mia took the train to York. It left at nine in the morning.", `{"ok":false,"feedback_interface":"Это повтор текста о Мие. Расскажите о своей поездке."}`, "", false, true},
	{"new-context-valid", aiTutorStageProduction, "Yesterday I caught a coach to the coast. It departed just before eight.", `{"ok":true,"feedback_interface":"Есть новый рассказ, прошедшее время, транспорт, место и время."}`, "", true, true},
	{"unknown-check-not-rejection", aiTutorStageProduction, "Yesterday I took a tram. I got off at the museum.", `{"ok":true,"correct":false}`, "", false, false},
}

func TestStage2ATutorFixturesUseExistingCheckerAndFeedbackParser(t *testing.T) {
	user := userState{LearningLanguage: "en", InterfaceLanguage: "ru", Level: "A2"}
	lesson := tutorEvalLesson()
	for _, fixture := range stage2aTextCases {
		t.Run(fixture.name, func(t *testing.T) {
			client := &fakeAITutorClient{responses: []string{fixture.feedback}}
			raw, err := newAITutorEngine(nil, client).checkFreeTextStage(context.Background(), user, lesson, fixture.stage, fixture.answer)
			if err != nil {
				t.Fatal(err)
			}
			if len(client.messages) != 1 || !strings.Contains(client.messages[0][1].Content, fixture.answer) {
				t.Fatal("the checker prompt lost the submitted answer")
			}
			accepted, valid := aiTutorCheckerDecision(raw)
			if accepted != fixture.accepted || valid != fixture.valid {
				t.Fatalf("accepted=%t valid=%t, want %t/%t", accepted, valid, fixture.accepted, fixture.valid)
			}
			if fixture.correction != "" {
				visible := aiTutorCheckerFeedbackMessage(fixture.stage, raw)
				if strings.Count(visible, fixture.correction) != 1 {
					t.Fatalf("expected one concrete target correction, got %q", visible)
				}
			}
		})
	}
}

func TestStage2ASpeechFixtureDoesNotTreatEmptyOrUnclearAsClearRepeat(t *testing.T) {
	const target = "I took a tram yesterday."
	user := userState{LearningLanguage: "en", InterfaceLanguage: "ru", Level: "A2"}
	// Transcription-level fixtures only: these do not measure recorder or STT quality.
	clear := audioTranscription{Text: "I took a tram yesterday", DurationSeconds: 2.4, Tokens: []transcriptionToken{
		{Token: "I", LogProb: -0.05}, {Token: "took", LogProb: -0.05}, {Token: "a", LogProb: -0.05}, {Token: "tram", LogProb: -0.05}, {Token: "yesterday", LogProb: -0.05},
	}}
	unclear := audioTranscription{Text: "I took a tram yesterday", DurationSeconds: 2.4, Tokens: []transcriptionToken{
		{Token: "I", LogProb: -1.2}, {Token: "took", LogProb: -1.2}, {Token: "a", LogProb: -1.2}, {Token: "tram", LogProb: -1.2}, {Token: "yesterday", LogProb: -1.2},
	}}
	empty := buildPronunciationTechnicalReport(user, target, audioTranscription{}, pronunciationModeExact)
	c := buildPronunciationTechnicalReport(user, target, clear, pronunciationModeExact)
	q := buildPronunciationTechnicalReport(user, target, unclear, pronunciationModeExact)
	if empty.Spoken != "" || empty.Similarity != 0 || len(empty.MissingWords) == 0 {
		t.Fatalf("empty recognition looked like speech: %+v", empty)
	}
	if c.Similarity < 95 || len(c.ProblemWords) != 0 || q.Similarity != c.Similarity ||
		q.AverageConfidence >= c.AverageConfidence || len(q.ProblemWords) == 0 || q.BaseScore >= c.BaseScore {
		t.Fatalf("equal transcript must not erase acoustic uncertainty: clear=%+v unclear=%+v", c, q)
	}
}

type stage2aEvent struct {
	learner, id, flow, kind, context, channel string
	at                                        time.Time
	form, goal                                bool
}

type stage2aFunnelCounts struct {
	eligible, retried, transferred, noRetry, retryWithoutTransfer int
}

func stage2aMeasureFunnel(events []stage2aEvent, asOf time.Time) (stage2aFunnelCounts, error) {
	const sevenDays = 7 * 24 * time.Hour
	var counts stage2aFunnelCounts
	byLearner := make(map[string][]stage2aEvent)
	seen := make(map[[2]string]stage2aEvent)
	for _, event := range events {
		key := [2]string{event.learner, event.id}
		if prior, ok := seen[key]; ok {
			if prior != event {
				return stage2aFunnelCounts{}, fmt.Errorf("conflicting synthetic event ID %q", event.id)
			}
			continue
		}
		seen[key] = event
		byLearner[event.learner] = append(byLearner[event.learner], event)
	}
	for _, history := range byLearner {
		sort.Slice(history, func(i, j int) bool {
			if history[i].at.Equal(history[j].at) {
				return history[i].id < history[j].id
			}
			return history[i].at.Before(history[j].at)
		})
		firstShown := -1
		for i, event := range history {
			if event.kind == "feedback_shown" {
				firstShown = i
				break
			}
		}
		if firstShown < 0 {
			continue
		}
		origin := history[firstShown]
		end := origin.at.Add(sevenDays)
		if end.After(asOf) {
			continue // No full observation window yet.
		}
		counts.eligible++
		retried, transferred := false, false
		for _, event := range history[firstShown+1:] {
			if event.at.After(end) {
				break
			}
			if event.flow != origin.flow {
				continue
			}
			switch event.kind {
			case "retry_submitted":
				retried = true
			case "transfer_checked":
				transferred = retried && origin.context != "" && event.context != "" &&
					event.context != origin.context && event.form && event.goal
			}
			if transferred {
				break
			}
		}
		switch {
		case transferred:
			counts.retried++
			counts.transferred++
		case retried:
			counts.retried++
			counts.retryWithoutTransfer++
		default:
			counts.noRetry++
		}
	}
	return counts, nil
}

func TestStage2AFunnelUsesFirstFeedbackShownAndRequiresLinkedNovelSuccess(t *testing.T) {
	base := time.Date(2026, 1, 5, 9, 0, 0, 0, time.UTC)
	asOf := base.Add(10 * 24 * time.Hour)
	const day = 24 * time.Hour
	e := func(owner, id, flow, kind, situation, channel string, at time.Duration, form, goal bool) stage2aEvent {
		return stage2aEvent{owner, id, flow, kind, situation, channel, base.Add(at), form, goal}
	}
	events := []stage2aEvent{
		// Records arrive out of order. The exact seven-day edge is inclusive.
		e("edge", "new", "lesson", "transfer_checked", "bus-coast", "telegram", 7*day, true, true),
		e("edge", "shown", "lesson", "feedback_shown", "train-york", "web", 0, false, false),
		e("edge", "retry", "lesson", "retry_submitted", "train-york", "telegram", day, false, false),
		e("edge", "retry", "lesson", "retry_submitted", "train-york", "telegram", day, false, false),
		e("cross", "shown", "lesson", "feedback_shown", "train-york", "telegram", 0, false, false),
		e("cross", "retry", "lesson", "retry_submitted", "train-york", "web", day, false, false),
		e("cross", "new", "lesson", "transfer_checked", "tram-museum", "web", 2*day, true, true),
		e("late", "shown", "lesson", "feedback_shown", "train-york", "web", 0, false, false),
		e("late", "retry", "lesson", "retry_submitted", "train-york", "web", day, false, false),
		e("late", "shown-again", "other-lesson", "feedback_shown", "tram-museum", "web", 4*day, false, false),
		e("late", "new", "lesson", "transfer_checked", "bus-coast", "web", 7*day+time.Nanosecond, true, true),
		e("wrong-goal", "shown", "lesson", "feedback_shown", "train-york", "web", 0, false, false),
		e("wrong-goal", "retry", "lesson", "retry_submitted", "train-york", "web", day, false, false),
		e("wrong-goal", "new", "lesson", "transfer_checked", "tram-museum", "web", 2*day, true, false),
		e("same-context", "shown", "lesson", "feedback_shown", "train-york", "web", 0, false, false),
		e("same-context", "retry", "lesson", "retry_submitted", "train-york", "web", day, false, false),
		e("same-context", "new", "lesson", "transfer_checked", "train-york", "web", 2*day, true, true),
		e("no-return", "shown", "lesson", "feedback_shown", "train-york", "web", 0, false, false),
		e("no-return", "retry", "unrelated", "retry_submitted", "zoo", "web", day, false, false),
		e("no-template", "shown", "lesson", "feedback_shown", "train-york", "web", 0, false, false),
		e("immature", "shown", "lesson", "feedback_shown", "train-york", "web", 5*day, false, false),
		e("immature", "retry", "lesson", "retry_submitted", "train-york", "web", 6*day, false, false),
		e("immature", "new", "lesson", "transfer_checked", "tram-museum", "web", 7*day, true, true),
		e("proxy-only", "old-correction", "lesson", "review_resolved", "train-york", "web", 0, true, true),
	}
	want := stage2aFunnelCounts{eligible: 7, retried: 5, transferred: 2, noRetry: 2, retryWithoutTransfer: 3}
	got, err := stage2aMeasureFunnel(events, asOf)
	if err != nil || got != want {
		t.Fatalf("synthetic shown-funnel=%+v (%v), want %+v", got, err, want)
	}
	t.Logf("synthetic EN/RU A2 funnel: shown=%d retry=%d new_context=%d no_retry=%d retry_without_transfer=%d",
		got.eligible, got.retried, got.transferred, got.noRetry, got.retryWithoutTransfer)
}

func TestStage2AFunnelRejectsConflictingReplayAndSeparatesLearners(t *testing.T) {
	at := time.Date(2026, 1, 5, 9, 0, 0, 0, time.UTC)
	show := stage2aEvent{learner: "a", id: "shown", flow: "same-flow", kind: "feedback_shown", context: "source", at: at}
	retry := stage2aEvent{learner: "b", id: "shown", flow: "same-flow", kind: "retry_submitted", context: "source", at: at.Add(time.Hour)}
	if got, err := stage2aMeasureFunnel([]stage2aEvent{show, retry}, at.Add(8*24*time.Hour)); err != nil || got != (stage2aFunnelCounts{eligible: 1, noRetry: 1}) {
		t.Fatalf("cross-learner event must not advance the funnel: %+v %v", got, err)
	}
	conflict := show
	conflict.context = "different-source"
	if _, err := stage2aMeasureFunnel([]stage2aEvent{show, conflict}, at.Add(8*24*time.Hour)); err == nil {
		t.Fatal("a replayed learner/event ID with different content must be rejected")
	}
}

type stage2aLatency struct {
	n, observed, p50ms, p95ms int
}

func stage2aSummarizeLatency(samples []*int) stage2aLatency {
	out := stage2aLatency{n: len(samples)}
	values := make([]int, 0, len(samples))
	for _, sample := range samples {
		if sample != nil && *sample >= 0 {
			values = append(values, *sample)
		}
	}
	out.observed = len(values)
	if out.observed > 0 {
		sort.Ints(values)
		nearest := func(percent int) int { return values[(percent*out.observed+99)/100-1] }
		out.p50ms = nearest(50)
		out.p95ms = nearest(95)
	}
	return out
}

type stage2aVoiceAttempt struct {
	committed bool
	costs     []*int // microcredits per provider request; nil means unknown
}

type stage2aVoiceCost struct {
	completed, calls, pricedCalls, completedFullyPriced int
	knownMicrocredits                                   int
	perCompletion                                       *float64
}

func stage2aSummarizeCost(attempts []stage2aVoiceAttempt) stage2aVoiceCost {
	var out stage2aVoiceCost
	for _, attempt := range attempts {
		out.calls += len(attempt.costs)
		fullyPriced := len(attempt.costs) > 0
		for _, cost := range attempt.costs {
			if cost == nil || *cost < 0 {
				fullyPriced = false
				continue
			}
			out.pricedCalls++
			out.knownMicrocredits += *cost
		}
		if attempt.committed {
			out.completed++
			if fullyPriced {
				out.completedFullyPriced++
			}
		}
	}
	if out.completed > 0 && out.pricedCalls > 0 {
		knownPerCompletion := float64(out.knownMicrocredits) / float64(out.completed)
		out.perCompletion = &knownPerCompletion
	}
	return out
}

func TestStage2ALatencyAndVoiceCostSyntheticBaselines(t *testing.T) {
	num := func(n int) *int { return &n }
	got := stage2aSummarizeLatency([]*int{num(400), num(1200), nil, num(250), num(1000), num(100), nil, nil})
	if want := (stage2aLatency{n: 8, observed: 5, p50ms: 400, p95ms: 1200}); got != want {
		t.Fatalf("latency=%+v, want %+v", got, want)
	}
	attempts := []stage2aVoiceAttempt{
		{committed: true, costs: []*int{num(12000), num(0)}},
		{committed: true, costs: []*int{nil, num(8000)}},
		{committed: false, costs: []*int{num(19000), nil}},
	}
	cost := stage2aSummarizeCost(attempts)
	value := 19500.0
	want := stage2aVoiceCost{completed: 2, calls: 6, pricedCalls: 4, completedFullyPriced: 1, knownMicrocredits: 39000, perCompletion: &value}
	if !reflect.DeepEqual(cost, want) {
		t.Fatalf("voice cost=%+v, want %+v", cost, want)
	}
	if x := stage2aSummarizeCost([]stage2aVoiceAttempt{{committed: true, costs: []*int{nil}}}); x.perCompletion != nil {
		t.Fatal("completely unknown cost must not report zero")
	}
	if x := stage2aSummarizeCost([]stage2aVoiceAttempt{{costs: []*int{num(0)}}}); x.perCompletion != nil {
		t.Fatal("cost per completion is unavailable without a completion")
	}
	if x := stage2aSummarizeCost([]stage2aVoiceAttempt{{committed: true, costs: []*int{num(0)}}}); x.perCompletion == nil || *x.perCompletion != 0 {
		t.Fatal("explicitly free priced work is a real zero, not unknown")
	}
	t.Logf("synthetic: latency p50=%dms p95=%dms (n=%d/%d); known voice=%d microcredits, coverage=%d/%d priced requests, %.0f microcredits/committed attempt (lower bound)",
		got.p50ms, got.p95ms, got.observed, got.n, cost.knownMicrocredits, cost.pricedCalls, cost.calls, *cost.perCompletion)
}
