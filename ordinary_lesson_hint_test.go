package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
)

type ordinaryHintFixture struct {
	name, lang, ui, level, answer, prose string
	suggested                            []mistakeEntry
	malformed                            bool
	wantWord, wantAudio                  string
	wantCorrection                       string
}

func TestOrdinaryLessonHintRubric(t *testing.T) {
	for _, tc := range []ordinaryHintFixture{
		{
			name: "A1_EN_article_insert_with_higher_priority_grounded_span", lang: "en", ui: "ru", level: "A1", answer: "I have a apple.",
			prose:     "1) Completely different destination.\n2) A short reason.",
			suggested: []mistakeEntry{{Word: "apple tree", Correction: "pear tree"}, {Word: "a apple", Correction: "an apple", Explanation: "Используйте an перед гласным звуком."}, {Word: "have", Correction: "own"}},
			wantWord:  "a apple", wantAudio: "I have an apple.",
		},
		{
			name: "A2_EN_well_formed_paraphrase_has_no_forced_correction", lang: "en", ui: "ru", level: "A2", answer: "I travelled by train yesterday.",
			prose: "1) Ответ подходит.\n2) Смысл понятен.", wantAudio: "",
		},
		{
			name: "A2_EN_missing_contract_keeps_feedback_without_secondary_guess", lang: "en", ui: "ru", level: "A2", answer: "Yesterday I took the train.",
			prose: "1) Ответ подходит.", malformed: true, wantAudio: "",
		},
		{
			name: "A2_EN_token_boundary_case_and_noop", lang: "en", ui: "en", level: "A2", answer: "Yesterday she went shopping.",
			prose:     "No correction needed.",
			suggested: []mistakeEntry{{Word: "he", Correction: "I"}, {Word: "She went", Correction: "she went."}},
		},
		{
			name: "A2_EN_short_grounded_deletion", lang: "en", ui: "en", level: "A2", answer: "I really very like it.",
			prose: "Take out the extra word.", suggested: []mistakeEntry{{Word: "really very", Correction: "really"}},
			wantWord: "really very", wantAudio: "I really like it.",
		},
		{
			name: "B1_EN_amount_and_polarity_cannot_be_changed", lang: "en", ui: "ru", level: "B1", answer: "I didn't take the bus at 7.",
			prose:     "Ваш ответ понятен.",
			suggested: []mistakeEntry{{Word: "didn't take the bus at 7", Correction: "took the bus at 9"}, {Word: "didn't take the bus", Correction: "took the bus"}},
		},
		{
			name: "B1_RU_contiguous_infinitive_keeps_rest_of_sentence", lang: "ru", ui: "en", level: "B1", answer: "Мы договорились встретится в семь.",
			prose: "Use the infinitive.", suggested: []mistakeEntry{{Word: "встретится", Correction: "встретиться", Explanation: "Use the infinitive after договорились."}},
			wantWord: "встретится", wantAudio: "Мы договорились встретиться в семь.",
		},
		{
			name: "B2_RU_typographic_e_quote_does_not_invent_learner_text", lang: "ru", ui: "en", level: "B2", answer: "Я пошёл на библиотеке после школы.",
			prose: "Use the direction phrase.", suggested: []mistakeEntry{{Word: "пошел на библиотеке", Correction: "пошёл в библиотеку"}},
			wantWord: "пошёл на библиотеке", wantAudio: "Я пошёл в библиотеку после школы.",
		},
		{
			name: "B1_EN_broad_rewrite_does_not_become_a_corrected_example", lang: "en", ui: "ru", level: "B1", answer: "Yesterday I walked home after work.",
			prose: "Оставьте исходные факты.", suggested: []mistakeEntry{{Word: "Yesterday I walked home after work", Correction: "On Monday I took a train to York"}},
		},
		{
			name: "B1_EN_mixed_answer_plays_only_grounded_target_chunk", lang: "en", ui: "ru", level: "B1", answer: "I goed home вчера.",
			prose: "Исправьте форму глагола.", suggested: []mistakeEntry{{Word: "goed", Correction: "went"}},
			wantWord: "goed", wantAudio: "went",
		},
		{
			name: "A2_EN_model_terminal_punctuation_does_not_split_learner_sentence", lang: "en", ui: "ru", level: "A2", answer: "I goed home.",
			prose: "Use the past form.", suggested: []mistakeEntry{{Word: "goed", Correction: "went."}},
			wantWord: "goed", wantCorrection: "went", wantAudio: "I went home.",
		},
		{
			name: "A2_EN_original_terminal_punctuation_and_apostrophe_survive", lang: "en", ui: "en", level: "A2", answer: "I dont!",
			prose: "Use an apostrophe.", suggested: []mistakeEntry{{Word: "dont", Correction: "don't."}},
			wantWord: "dont", wantCorrection: "don't", wantAudio: "I don't!",
		},
		{
			name: "B1_RU_remove_wrapper_and_comma_but_keep_lexical_hyphen", lang: "ru", ui: "en", level: "B1", answer: "Это кое как работает.",
			prose: "Use a hyphen.", suggested: []mistakeEntry{{Word: "кое как", Correction: "«кое-как,»"}},
			wantWord: "кое как", wantCorrection: "кое-как", wantAudio: "Это кое-как работает.",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			api, s, cookie := newTestWebAPI(t)
			if _, err := s.db.Exec("UPDATE users SET learning_language=?,interface_language=?,level=? WHERE telegram_id=-42", tc.lang, tc.ui, tc.level); err != nil {
				t.Fatal(err)
			}
			if err := s.saveLesson(-42, "Write an answer that keeps the original situation."); err != nil {
				t.Fatal(err)
			}
			before, err := s.getOrCreateUser(-42, "tester")
			if err != nil {
				t.Fatal(err)
			}
			raw := tc.prose
			if !tc.malformed {
				items := make([]map[string]string, 0, len(tc.suggested))
				for _, entry := range tc.suggested {
					items = append(items, map[string]string{"word": entry.Word, "correction": entry.Correction, "explanation": entry.Explanation})
				}
				payload, err := json.Marshal(items)
				if err != nil {
					t.Fatal(err)
				}
				raw += "\n" + mistakesSentinel + "\n" + string(payload)
			}
			calls := 0
			api.bot.openrouter = newOpenRouterClient("synthetic-fixture", "test", "http://localhost", "test", &http.Client{Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
				calls++
				result := raw
				if calls > 1 {
					result = `[{"word":"train","correction":"bus","explanation":"Unknown."}]`
				}
				payload, err := json.Marshal(map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": result}}}})
				if err != nil {
					t.Fatal(err)
				}
				return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(bytes.NewReader(payload))}, nil
			})})
			receiptID := before.LastLessonAttemptID
			body, err := json.Marshal(map[string]string{"text": tc.answer})
			if err != nil {
				t.Fatal(err)
			}
			first := submitOrdinaryLessonFixture(api, cookie, "application/json", receiptID, bytes.NewReader(body))
			var result map[string]any
			if first.Code != 200 || json.Unmarshal(first.Body.Bytes(), &result) != nil {
				t.Fatalf("lesson failed: %d %s", first.Code, first.Body)
			}
			items, _ := result["mistakes"].([]any)
			wantCount := 0
			if tc.wantWord != "" {
				wantCount = 1
			}
			if len(items) != wantCount || len(items) > 0 && items[0].(map[string]any)["word"] != tc.wantWord {
				t.Errorf("grounded correction: got %#v; want one %q (empty means none)", items, tc.wantWord)
			}
			if tc.wantCorrection != "" && (len(items) != 1 || items[0].(map[string]any)["correction"] != tc.wantCorrection) {
				t.Errorf("stored correction: got %#v, want %q", items, tc.wantCorrection)
			}
			if got := result["correction_audio_text"]; got != tc.wantAudio {
				t.Errorf("grounded audio: got %#v, want %q", got, tc.wantAudio)
			}
			if result["feedback"] != tc.prose || result["transcript"] != tc.answer {
				t.Fatal("existing readable feedback or transcript was lost")
			}
			after, _ := s.getOrCreateUser(-42, "tester")
			if after.XP != before.XP+20 || after.LessonCount != before.LessonCount+1 {
				t.Fatal("lesson progress did not advance exactly once")
			}
			reviews := requestJSON(t, api, cookie, http.MethodGet, "/api/learning-reviews", nil)
			queued, _ := reviews["items"].([]any)
			if len(queued) != wantCount {
				t.Errorf("review items = %d, want %d", len(queued), wantCount)
			}
			replay := submitOrdinaryLessonFixture(api, cookie, "application/json", receiptID, bytes.NewReader(body))
			var replayResult map[string]any
			if replay.Code != 200 || json.Unmarshal(replay.Body.Bytes(), &replayResult) != nil || replayResult["replayed"] != true || replayResult["correction_audio_text"] != result["correction_audio_text"] || replayResult["feedback"] != result["feedback"] {
				t.Fatal("receipt lost instructional context")
			}
			if calls != 1 {
				t.Errorf("initial check plus replay used %d provider calls, want one", calls)
			}
		})
	}
}

func TestOrdinaryLessonHintPromptDoesNotForceCorrection(t *testing.T) {
	previous := appPromptRegistry.entries
	t.Cleanup(func() {
		appPromptRegistry.mu.Lock()
		appPromptRegistry.entries = previous
		appPromptRegistry.mu.Unlock()
	})
	check := func(name string) {
		t.Run(name, func(t *testing.T) {
			msg := feedbackPrompt(userLearningLanguage(userState{LearningLanguage: "en"}), userInterfaceLanguage(userState{InterfaceLanguage: "ru"}), "A2", "Say where you went.", "We went by train.")
			rendered := strings.ToLower(msg[0].Content + "\n" + msg[1].Content)
			for _, part := range []string{"valid paraphrase", "do not invent", "verbatim span", "preserve the learner's meaning", "invite one short retry", "do not guess", "at most one"} {
				if !strings.Contains(rendered, part) {
					t.Errorf("prompt misses %q", part)
				}
			}
			if strings.Contains(rendered, "exactly three compact numbered sections") {
				t.Error("the prompt forces a correction-shaped answer even for valid responses")
			}
		})
	}
	appPromptRegistry.mu.Lock()
	appPromptRegistry.entries = map[string]promptSpec{}
	appPromptRegistry.mu.Unlock()
	check("fallback")
	if _, err := loadAppPromptFile("app_prompts.json"); err != nil {
		t.Fatal(err)
	}
	check("runtime-template")
}
