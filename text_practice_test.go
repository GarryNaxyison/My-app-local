package main

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestTextPracticeWordsRequireWholePassageTerms(t *testing.T) {
	got := textPracticeWords("The train leaves at nine.", []textPracticeWord{
		{Word: "rain", Translation: "дождь"},
		{Word: "train", Translation: "поезд"},
		{Word: "Train", Translation: "поезд"},
		{Word: "at nine", Translation: "в девять"},
	})
	if len(got) != 2 || got[0].Word != "train" || got[1].Word != "at nine" {
		t.Fatalf("unexpected cards: %+v", got)
	}
}

func TestTextPracticeScenarioResponse(t *testing.T) {
	api, _, cookie := newTestWebAPI(t)
	scenario := "  Tell your friend when to arrive at the station.  "
	api.bot.openrouter = newOpenRouterClient("test", "test", "", "", &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		payload, _ := json.Marshal(map[string]any{"scenario": scenario, "questions": []string{"When?", "Where?"}})
		body, _ := json.Marshal(map[string]any{"choices": []any{map[string]any{"message": map[string]any{"content": string(payload)}}}})
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(string(body)))}, nil
	})})
	for _, want := range []string{strings.TrimSpace(scenario), ""} {
		result := requestJSON(t, api, cookie, "POST", "/api/practice/text-questions", map[string]any{"text": "Meet me at the station at nine."})
		if result["scenario"] != want || len(result["questions"].([]any)) != 2 {
			t.Fatal(result)
		}
		scenario = strings.Repeat("я", 241)
	}
}
