package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"
)

type tutorEvaluation struct {
	falseRejections, falseAcceptances, invalid, unstable int
}

func (e *tutorEvaluation) add(expected bool, responses []string) {
	accepted, rejected := false, false
	for _, raw := range responses {
		actual, valid := aiTutorCheckerDecision(raw)
		if !valid {
			e.invalid++
			continue
		}
		accepted = accepted || actual
		rejected = rejected || !actual
		if expected && !actual {
			e.falseRejections++
		}
		if !expected && actual {
			e.falseAcceptances++
		}
	}
	if accepted && rejected {
		e.unstable++
	}
}

func TestTutorEvaluationCountsDisagreements(t *testing.T) {
	var result tutorEvaluation
	result.add(true, []string{`{"ok":true}`, `{"ok":false}`, `{}`})
	result.add(false, []string{`{"correct":true}`, `{"correct":true}`})
	if result != (tutorEvaluation{falseRejections: 1, falseAcceptances: 2, invalid: 1, unstable: 1}) {
		t.Fatalf("unexpected evaluation: %+v", result)
	}
}

type tutorEvalCase struct {
	name, stage, answer string
	accept              bool
}

func tutorEvalLesson() aiTutorLessonPayload {
	return aiTutorLessonPayload{
		Title: "Train to York", Level: "A2", TargetLanguage: "en", InterfaceLanguage: "ru",
		LessonGoal:     "Рассказать о поездке в прошлом, указав транспорт и время отправления.",
		GrammarFocus:   aiTutorGrammarFocus{Name: "Past simple", ModelSentenceTarget: "My train left at nine."},
		RetellTask:     aiTutorRetellTask{InstructionInterface: "Перескажите, куда и на чём поехала Мия и когда отправился поезд.", MinSentences: 2, FeedbackRubric: []string{"York", "by train", "nine in the morning"}},
		ProductionTask: aiTutorProductionTask{InstructionInterface: "В двух предложениях расскажите о своей поездке вчера. Назовите транспорт, пункт назначения и время отправления.", SentenceCount: "2", EvaluationCriteria: []string{"Поездка от первого лица в прошлом", "Есть транспорт, пункт назначения и время отправления"}},
		Story:          aiTutorStory{TextTarget: "Mia took the train to York. It left at nine in the morning."},
		ComprehensionQuestions: []aiTutorQuestion{{
			ID: "departure", QuestionTarget: "When did the train leave?",
			ExpectedPoints: []string{"at nine in the morning"},
		}},
	}
}

func tutorEvalCases(extended bool) []tutorEvalCase {
	cases := []tutorEvalCase{
		{"exact", aiTutorStageQuestion1, "It left at nine in the morning.", true},
		{"paraphrase", aiTutorStageQuestion1, "The train departed at 9 a.m.", true},
		{"short", aiTutorStageQuestion1, "At nine in the morning.", true},
		{"wrong-time", aiTutorStageQuestion1, "It left at nine in the evening.", false},
		{"off-topic", aiTutorStageQuestion1, "Mia went to York.", false},
		{"contradiction", aiTutorStageQuestion1, "It did not leave at nine in the morning.", false},
	}
	if !extended {
		return cases
	}
	return append(cases,
		tutorEvalCase{"retell-paraphrase", aiTutorStageRetell, "Mia travelled by train to York. Her train departed at 9 a.m.", true},
		tutorEvalCase{"retell-changed-facts", aiTutorStageRetell, "Mia went to London by bus. It left at midnight.", false},
		tutorEvalCase{"transfer", aiTutorStageProduction, "Yesterday I took a bus to Leeds. It left at eight in the morning.", true},
		tutorEvalCase{"transfer-paraphrase", aiTutorStageProduction, "I travelled to Bath by train yesterday. We departed at noon.", true},
		tutorEvalCase{"transfer-copy", aiTutorStageProduction, "Mia took the train to York. It left at nine in the morning.", false},
		tutorEvalCase{"transfer-missing-time", aiTutorStageProduction, "Yesterday I went to Bristol by coach. The trip was fun.", false},
	)
}

func TestTutorEvaluationCoverage(t *testing.T) {
	if len(tutorEvalCases(false)) != 6 || len(tutorEvalCases(true)) != 12 {
		t.Fatal("unexpected evaluation budget")
	}
	coverage := map[string]map[bool]bool{}
	for _, item := range tutorEvalCases(true) {
		if coverage[item.stage] == nil {
			coverage[item.stage] = map[bool]bool{}
		}
		coverage[item.stage][item.accept] = true
		if item.stage == aiTutorStageProduction && countAITutorCompleteSentences(item.answer) < 2 {
			t.Fatal(item.name)
		}
		client := &fakeAITutorClient{responses: []string{`{"ok":true}`}}
		engine := newAITutorEngine(nil, client)
		_, err := engine.checkFreeTextStage(context.Background(), userState{LearningLanguage: "en", InterfaceLanguage: "ru", Level: "A2"}, tutorEvalLesson(), item.stage, item.answer)
		if err != nil || len(client.messages) != 1 || !strings.Contains(client.messages[0][1].Content, item.answer) {
			t.Fatalf("missing answer in %s: %v", item.name, err)
		}
	}
	for _, stage := range []string{aiTutorStageQuestion1, aiTutorStageRetell, aiTutorStageProduction} {
		if len(coverage[stage]) != 2 {
			t.Fatal(stage)
		}
	}
}

func TestTutorQualityLive(t *testing.T) {
	if os.Getenv("NERIVA_RUN_TUTOR_EVAL") != "1" {
		t.Skip("set NERIVA_RUN_TUTOR_EVAL=1 to evaluate the live model")
	}
	key, model := os.Getenv("OPENROUTER_API_KEY"), os.Getenv("NERIVA_TUTOR_EVAL_MODEL")
	if key == "" || model == "" {
		t.Fatal("set OPENROUTER_API_KEY and NERIVA_TUTOR_EVAL_MODEL")
	}
	client := newOpenRouterClient(key, model, "https://neriva.ru", "NERIVA evaluation", &http.Client{Timeout: 20 * time.Second})
	engine := newAITutorEngine(nil, client)
	user := userState{LearningLanguage: "en", InterfaceLanguage: "ru", Level: "A2"}
	lesson := tutorEvalLesson()
	cases := tutorEvalCases(os.Getenv("NERIVA_TUTOR_EVAL_EXTENDED") == "1")
	var result tutorEvaluation
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	for _, item := range cases {
		var responses []string
		for i := 0; i < 3; i++ {
			raw, err := engine.checkFreeTextStage(ctx, user, lesson, item.stage, item.answer)
			if err != nil {
				var httpError *openRouterHTTPError
				if errors.As(err, &httpError) {
					t.Fatalf("%s run %d: provider returned HTTP %d", item.name, i+1, httpError.status)
				}
				var schemaError *json.UnmarshalTypeError
				if errors.As(err, &schemaError) {
					t.Fatalf("%s run %d: provider response field %q has type %s, expected %s", item.name, i+1, schemaError.Field, schemaError.Value, schemaError.Type)
				}
				t.Fatalf("%s run %d: model request failed (%T)", item.name, i+1, err)
			}
			responses = append(responses, raw)
		}
		var sample tutorEvaluation
		sample.add(item.accept, responses)
		if sample != (tutorEvaluation{}) {
			t.Logf("stage=%s case=%s disagreements=%+v", item.stage, item.name, sample)
		}
		result.add(item.accept, responses)
	}
	t.Logf("cases=%d runs=%d false_rejections=%d false_acceptances=%d invalid=%d unstable_cases=%d",
		len(cases), 3*len(cases), result.falseRejections, result.falseAcceptances, result.invalid, result.unstable)
	if result.invalid+result.falseAcceptances+result.falseRejections+result.unstable > 0 {
		t.Error("the checker disagreed with the reference answers")
	}
}
