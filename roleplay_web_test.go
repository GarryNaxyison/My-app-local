package main

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
)

const restaurantRequest = "ROLEPLAY_TOOL_V2\nScenario: Restaurant\nAI role: Waiter\nGoal: Order food\nLearner line: Could I have soup?\n\nRun this as a roleplay."

func TestRoleplayRequestSeparatesSpeechAndInstructions(t *testing.T) {
	for _, bad := range []string{"Hi", "Please read " + restaurantRequest, "ROLEPLAY_TOOL_V2\nLearner line: Hi", "ROLEPLAY_TOOL_V2\nScenario: Cafe"} {
		if _, ok := parseRoleplayTurn(bad); ok {
			t.Fatalf("unexpected roleplay for %q", bad)
		}
	}
	input := webPracticeInput{text: restaurantRequest}
	input.applyTranscript("  I would like pasta.  ")
	if input.text != "I would like pasta." || !input.fromVoice || !strings.Contains(input.roleplay, "Learner line: I would like pasta.\n\nRun") || strings.Contains(input.roleplay, "soup") {
		t.Fatalf("voice did not replace only the learner line: %+v", input)
	}
	plain := webPracticeInput{text: "original draft"}
	plain.applyTranscript("normal voice")
	if plain.text != "normal voice" || plain.roleplay != "" {
		t.Fatal("plain practice changed")
	}
}

func TestWebRoleplayUsesDedicatedPrompt(t *testing.T) {
	api, store, cookie := newTestWebAPI(t)
	if err := store.savePracticeHistory(-42, []string{"unrelated chat"}); err != nil {
		t.Fatal(err)
	}
	api.bot.openrouter = newOpenRouterClient("test-key", "mock", "http://localhost", "test", &http.Client{
		Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			var payload struct {
				Messages []chatMessage `json:"messages"`
			}
			if err := json.NewDecoder(req.Body).Decode(&payload); err != nil {
				t.Fatal(err)
			}
			if len(payload.Messages) < 2 || !strings.Contains(payload.Messages[0].Content, "dedicated AI roleplay") ||
				!strings.Contains(payload.Messages[1].Content, "Learner line: Could I have soup?") ||
				strings.Contains(payload.Messages[1].Content, "unrelated chat") {
				t.Fatal("wrong roleplay context")
			}
			return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": []string{"application/json"}},
				Body: io.NopCloser(strings.NewReader(`{"choices":[{"message":{"content":"Of course!\n---MISTAKES---\n[]"}}]}`))}, nil
		}),
	})
	result := requestJSON(t, api, cookie, http.MethodPost, "/api/practice", map[string]any{"text": restaurantRequest})
	if result["transcript"] != "Could I have soup?" || result["reply"] != "Of course!" {
		t.Fatal("incorrect learner-facing response")
	}
	user, err := store.getOrCreateUser(-42, "tester")
	if err != nil || len(user.PracticeHistory) != 1 || user.PracticeHistory[0] != "unrelated chat" {
		t.Fatal("scene changed normal practice history")
	}
}
