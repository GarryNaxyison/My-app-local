package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strconv"
	"strings"
	"sync"
	"time"
)

const aiTutorPromotionThreshold = 88
const aiTutorCompletionXP = 40
const aiTutorGenerationAttempts = 3

var aiTutorSubmitLocks [64]sync.Mutex

type aiTutorCompletionClient interface {
	complete(ctx context.Context, messages []chatMessage, temperature float64, maxTokens int) (string, error)
}

type aiTutorEngine struct {
	store store
	ai    aiTutorCompletionClient
	now   func() time.Time
}

type aiTutorStep struct {
	Stage       string               `json:"stage"`
	Kind        string               `json:"kind"`
	Title       string               `json:"title"`
	Instruction string               `json:"instruction"`
	Lesson      aiTutorLessonPayload `json:"lesson,omitempty"`
	Word        *aiTutorWord         `json:"word,omitempty"`
	Question    *aiTutorQuestion     `json:"question,omitempty"`
	Options     []aiTutorStepOption  `json:"options,omitempty"`
}

type aiTutorStepOption struct {
	ID      string `json:"id"`
	Text    string `json:"text"`
	Correct bool   `json:"-"`
}

type aiTutorFeedback struct {
	OK      bool   `json:"ok"`
	Message string `json:"message"`
	JSON    string `json:"json,omitempty"`
}

type aiTutorResult struct {
	Session       aiTutorSessionRecord `json:"session"`
	Lesson        aiTutorLessonRecord  `json:"lesson"`
	NextStep      aiTutorStep          `json:"next_step"`
	Feedback      aiTutorFeedback      `json:"feedback,omitempty"`
	FeedbackStage string               `json:"feedback_stage,omitempty"`
	Restored      bool                 `json:"-"`
}

type aiTutorSubmitInput struct {
	Stage  string `json:"stage,omitempty"`
	Text   string `json:"text"`
	Choice string `json:"choice"`
}

type aiTutorQualityResult struct {
	Approved bool     `json:"approved"`
	Score    int      `json:"score"`
	Issues   []string `json:"critical_issues"`
}

func newAITutorEngine(store store, ai aiTutorCompletionClient) *aiTutorEngine {
	return &aiTutorEngine{store: store, ai: ai, now: time.Now}
}

func (e *aiTutorEngine) Start(ctx context.Context, user userState, surface string) (aiTutorResult, error) {
	language := normalizeLearningLanguage(user.LearningLanguage)
	interfaceLanguage := normalizeInterfaceLanguage(user.InterfaceLanguage)
	level := normalizeCEFRLevel(user.Level)
	levelBand := aiTutorLevelBand(level)
	if session, lesson, ok, err := e.store.activeAITutorSessionForContext(user.TelegramID, language, interfaceLanguage, levelBand, surface); err != nil {
		return aiTutorResult{}, err
	} else if ok && aiTutorLessonMatchesLearningFocus(lesson, user.LearningFocus) {
		return aiTutorResult{
			Session:  session,
			Lesson:   lesson,
			NextStep: aiTutorBuildStep(lesson.Payload, session.CurrentStage),
		}, nil
	}
	if approved, ok, err := e.store.findApprovedAITutorLesson(language, interfaceLanguage, levelBand, user.TelegramID); err != nil {
		return aiTutorResult{}, err
	} else if ok && aiTutorLessonMatchesLearningFocus(approved, user.LearningFocus) {
		seedAITutorVocabulary(approved.Payload)
		return e.createSessionForLesson(user, surface, approved)
	}
	usedCount, err := e.store.aiTutorSessionCountForContext(user.TelegramID, language, interfaceLanguage, levelBand)
	if err != nil {
		return aiTutorResult{}, err
	}
	var lesson aiTutorLessonRecord
	var generationErr error
	for attempt := 0; attempt < aiTutorGenerationAttempts; attempt++ {
		lesson, generationErr = e.generateLesson(ctx, user, usedCount+attempt)
		if generationErr == nil {
			break
		}
		if ctx.Err() != nil {
			return aiTutorResult{}, ctx.Err()
		}
	}
	if generationErr != nil {
		return aiTutorResult{}, fmt.Errorf("AI Tutor could not prepare a lesson after %d attempts: %w", aiTutorGenerationAttempts, generationErr)
	}
	if err := e.store.saveAITutorLesson(lesson); err != nil {
		return aiTutorResult{}, err
	}
	seedAITutorVocabulary(lesson.Payload)
	return e.createSessionForLesson(user, surface, lesson)
}

// Store useful single words from a validated lesson as shared starter vocabulary.
// This is best effort: vocabulary storage must never block opening the lesson.
func seedAITutorVocabulary(payload aiTutorLessonPayload) {
	language := normalizeLearningLanguage(payload.TargetLanguage)
	interfaceLanguage := normalizeInterfaceLanguage(payload.InterfaceLanguage)
	for _, lessonWord := range payload.Words {
		target := strings.TrimSpace(lessonWord.Target)
		if !vocabularyLearningWordPattern.MatchString(target) {
			continue
		}
		russian := strings.TrimSpace(lessonWord.RussianTranslation)
		if russian == "" && interfaceLanguage == "ru" {
			russian = strings.TrimSpace(lessonWord.InterfaceTranslation)
		}
		if russian == "" {
			continue
		}
		translations := map[string]string{"ru": russian}
		if interfaceLanguage != "ru" && strings.TrimSpace(lessonWord.InterfaceTranslation) != "" {
			translations[interfaceLanguage] = strings.TrimSpace(lessonWord.InterfaceTranslation)
		}
		word := vocabWord{
			ID: makeVocabID(language, target), Language: language, English: target, Russian: russian,
			Context: strings.TrimSpace(lessonWord.ExampleSentenceTarget), Translations: translations,
			Level: payload.Level, Topic: payload.Theme, PartOfSpeech: lessonWord.PartOfSpeech, Source: "ai_tutor",
		}
		if _, err := sqliteVocabularyAIWordSet(word, "openai/gpt-6-luna", "validated AI Tutor lesson"); err != nil {
			log.Printf("AI Tutor vocabulary seed skipped for %s: %v", word.ID, err)
		}
	}
}

func (e *aiTutorEngine) Submit(ctx context.Context, user userState, sessionID string, input aiTutorSubmitInput) (result aiTutorResult, resultErr error) {
	// Fixed stripes serialize session mutations across engine instances without retaining session IDs.
	var stripe uint32
	for _, c := range sessionID {
		stripe = stripe*31 + uint32(c)
	}
	lock := &aiTutorSubmitLocks[stripe%uint32(len(aiTutorSubmitLocks))]
	lock.Lock()
	defer lock.Unlock()
	session, ok, err := e.store.getAITutorSession(sessionID)
	if err != nil {
		return aiTutorResult{}, err
	}
	if !ok || session.TelegramID != user.TelegramID {
		return aiTutorResult{}, errors.New("AI Tutor session not found")
	}
	lesson, ok, err := e.store.getAITutorLesson(session.LessonID)
	if err != nil {
		return aiTutorResult{}, err
	}
	if !ok {
		return aiTutorResult{}, errors.New("AI Tutor lesson not found")
	}
	if session.Status == aiTutorSessionComplete {
		return aiTutorResult{Session: session, Lesson: lesson, NextStep: aiTutorBuildStep(lesson.Payload, aiTutorStageComplete)}, nil
	}

	current := session.CurrentStage
	if input.Stage != "" && input.Stage != current {
		return aiTutorResult{}, errors.New("AI Tutor step changed; reload the current step")
	}
	answerText := strings.TrimSpace(input.Text)
	if strings.TrimSpace(input.Choice) != "" {
		answerText = strings.TrimSpace(input.Choice)
	}
	if aiTutorStageNeedsChecker(current) && answerText != "" {
		recordTutorLearningEvent(ctx, e.store, session, "tutor_answer_submitted", current, "text", e.now())
		defer func() {
			if resultErr == nil && result.Feedback.JSON != "" {
				recordTutorLearningEvent(ctx, e.store, session, "tutor_answer_checked", current, "text", e.now())
			}
		}()
	}
	if aiTutorStageNeedsChecker(current) {
		if current == aiTutorStageProduction && countAITutorCompleteSentences(answerText) < 2 {
			return aiTutorResult{
				Session:  session,
				Lesson:   lesson,
				NextStep: aiTutorBuildStep(lesson.Payload, current),
				Feedback: aiTutorFeedback{OK: false, Message: aiTutorNeedTwoSentencesMessage(user.InterfaceLanguage)},
			}, nil
		}
		checkRaw, err := e.checkFreeTextStage(ctx, user, lesson.Payload, current, answerText)
		if err != nil {
			return aiTutorResult{}, err
		}
		checkOK, valid := aiTutorCheckerDecision(checkRaw)
		if !valid {
			return aiTutorResult{}, errTutorVerdictUnavailable
		}
		if err := e.store.saveAITutorAnswer(aiTutorAnswerRecord{
			SessionID:    session.ID,
			Stage:        current,
			AnswerText:   answerText,
			FeedbackJSON: checkRaw,
			Correct:      checkOK,
			CreatedAt:    formatDBTime(e.now().UTC()),
		}); err != nil {
			return aiTutorResult{}, err
		}
		if !checkOK {
			return aiTutorResult{
				Session:  session,
				Lesson:   lesson,
				NextStep: aiTutorBuildStep(lesson.Payload, current),
				Feedback: aiTutorFeedback{OK: false, Message: aiTutorCheckerFeedbackMessage(current, checkRaw), JSON: checkRaw},
			}, nil
		}
		next := aiTutorNextStage(current)
		if err := e.store.updateAITutorSessionStage(session.ID, next, aiTutorSessionActive, ""); err != nil {
			return aiTutorResult{}, err
		}
		session.CurrentStage = next
		session.Status = aiTutorSessionActive
		session.UpdatedAt = formatDBTime(e.now().UTC())
		return aiTutorResult{
			Session:  session,
			Lesson:   lesson,
			NextStep: aiTutorBuildStep(lesson.Payload, next),
			Feedback: aiTutorFeedback{OK: true, Message: aiTutorCheckerFeedbackMessage(current, checkRaw), JSON: checkRaw},
		}, nil
	}
	if expectedChoice, ok := aiTutorExpectedRecallChoice(current, lesson.Payload); ok {
		if strings.TrimSpace(input.Choice) == "" {
			return aiTutorResult{
				Session:  session,
				Lesson:   lesson,
				NextStep: aiTutorBuildStep(lesson.Payload, current),
				Feedback: aiTutorFeedback{OK: false, Message: "Choose an answer."},
			}, nil
		}
		if strings.TrimSpace(input.Choice) != expectedChoice {
			return aiTutorResult{
				Session:  session,
				Lesson:   lesson,
				NextStep: aiTutorBuildStep(lesson.Payload, current),
				Feedback: aiTutorFeedback{OK: false, Message: "Try again."},
			}, nil
		}
	}
	if err := e.store.saveAITutorAnswer(aiTutorAnswerRecord{
		SessionID:  session.ID,
		Stage:      current,
		AnswerText: answerText,
		Correct:    true,
		CreatedAt:  formatDBTime(e.now().UTC()),
	}); err != nil {
		return aiTutorResult{}, err
	}

	next := aiTutorNextStage(current)
	status := aiTutorSessionActive
	completedAt := ""
	if current == aiTutorStageReviewSchedule || next == aiTutorStageComplete {
		status = aiTutorSessionComplete
		next = aiTutorStageComplete
		completedAt = formatDBTime(e.now().UTC())
		if err := e.store.completeAITutorSession(session.ID, user.TelegramID, aiTutorCompletionXP, completedAt, input.Choice); err != nil {
			return aiTutorResult{}, err
		}
		qualityCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		if err := e.finishAITutorLesson(qualityCtx, user, lesson, session.ID); err != nil {
			log.Printf("AI Tutor post-check skipped for session %s: %v", session.ID, err)
		}
		cancel()
	}
	if status != aiTutorSessionComplete {
		if err := e.store.updateAITutorSessionStage(session.ID, next, status, completedAt); err != nil {
			return aiTutorResult{}, err
		}
	}
	session.CurrentStage = next
	session.Status = status
	session.CompletedAt = completedAt
	session.UpdatedAt = formatDBTime(e.now().UTC())
	return aiTutorResult{
		Session:  session,
		Lesson:   lesson,
		NextStep: aiTutorBuildStep(lesson.Payload, next),
		Feedback: aiTutorFeedback{OK: true, Message: "Saved."},
	}, nil
}

var errTutorVerdictUnavailable = errors.New("The tutor could not check this answer. Please send it again.")

func tutorVerdictMessage(user userState) string {
	if normalizeInterfaceLanguage(user.InterfaceLanguage) == "ru" {
		return "Репетитор не смог проверить ответ. Отправьте его ещё раз."
	}
	return errTutorVerdictUnavailable.Error()
}

// A broken checker response is not evidence that the learner was wrong.
func aiTutorCheckerDecision(raw string) (accepted, valid bool) {
	var data map[string]any
	if err := json.Unmarshal([]byte(raw), &data); err != nil {
		return false, false
	}
	for _, key := range []string{"ok", "correct"} {
		if value, exists := data[key]; exists {
			decision, ok := value.(bool)
			if !ok || (valid && decision != accepted) {
				return false, false
			}
			accepted, valid = decision, true
		}
	}
	return accepted, valid
}

func aiTutorCheckerFeedbackMessage(stage string, raw string) string {
	var data map[string]any
	if err := json.Unmarshal([]byte(raw), &data); err != nil {
		return "Checked."
	}
	parts := make([]string, 0, 4)
	seen := make(map[string]bool)
	add := func(value any) {
		text, _ := value.(string)
		text = strings.TrimSpace(text)
		if text != "" && !seen[text] {
			seen[text] = true
			parts = append(parts, text)
		}
	}
	for _, key := range []string{"message", "feedback_interface", "advice_interface", "tip_interface", "corrected_answer_target", "corrected_version_target"} {
		add(data[key])
	}
	if stage == aiTutorStageProduction {
		recommendations, _ := data["recommendations_interface"].([]any)
		for _, item := range recommendations {
			add(item)
		}
	}
	if len(parts) == 0 {
		return "Checked."
	}
	return strings.Join(parts, " ")
}

func countAITutorCompleteSentences(text string) int {
	text = strings.TrimSpace(text)
	if text == "" {
		return 0
	}
	count := 0
	inSentence := false
	for _, char := range text {
		switch char {
		case '.', '!', '?', '。', '！', '？':
			if inSentence {
				count++
			}
			inSentence = false
		default:
			if !inSentence && !strings.ContainsRune(" \t\r\n,;:()[]{}\"'«»", char) {
				inSentence = true
			}
		}
	}
	if count == 0 && len(strings.Fields(text)) > 0 {
		return 1
	}
	return count
}

func aiTutorExpectedRecallChoice(stage string, lesson aiTutorLessonPayload) (string, bool) {
	index, ok := aiTutorStageIndex(stage, "word_recall_")
	if !ok || index < 0 || index >= len(lesson.Words) {
		return "", false
	}
	return strings.TrimSpace(lesson.Words[index].ID), true
}

func (e *aiTutorEngine) createSessionForLesson(user userState, surface string, lesson aiTutorLessonRecord) (aiTutorResult, error) {
	now := formatDBTime(e.now().UTC())
	session := aiTutorSessionRecord{
		ID:           aiTutorNewID("aits"),
		TelegramID:   user.TelegramID,
		LessonID:     lesson.ID,
		Surface:      strings.TrimSpace(surface),
		CurrentStage: aiTutorStageStoryIntro,
		Status:       aiTutorSessionActive,
		StartedAt:    now,
		UpdatedAt:    now,
	}
	if session.Surface == "" {
		session.Surface = "web"
	}
	if err := e.store.createAITutorSession(session); err != nil {
		return aiTutorResult{}, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	recordTutorLearningEvent(ctx, e.store, session, "tutor_started", "", "", e.now())
	return aiTutorResult{
		Session:  session,
		Lesson:   lesson,
		NextStep: aiTutorBuildStep(lesson.Payload, aiTutorStageStoryIntro),
	}, nil
}

func (e *aiTutorEngine) generateLesson(ctx context.Context, user userState, usedCount int) (aiTutorLessonRecord, error) {
	if e.ai == nil {
		return aiTutorLessonRecord{}, errors.New("ai tutor client is not configured")
	}
	language := userLearningLanguage(user)
	interfaceLanguage := userInterfaceLanguage(user)
	topicSeed := aiTutorTopicSeed(user, usedCount)
	raw, err := e.ai.complete(ctx, aiTutorLessonGenerationPrompt(language, interfaceLanguage, user.Level, topicSeed, nil), 0.4, 4000)
	if err != nil {
		return aiTutorLessonRecord{}, err
	}
	var payload aiTutorLessonPayload
	if err := json.Unmarshal([]byte(strings.TrimSpace(raw)), &payload); err != nil {
		return aiTutorLessonRecord{}, err
	}
	payload = normalizeAITutorLessonPayload(payload)
	if issues := validateAITutorLessonPayload(payload); len(issues) > 0 {
		return aiTutorLessonRecord{}, errors.New(strings.Join(issues, "; "))
	}
	qualityRaw, err := e.ai.complete(ctx, aiTutorQualityPrompt(language, interfaceLanguage, payload, nil, "preflight"), 0.1, 1200)
	if err != nil {
		return aiTutorLessonRecord{}, err
	}
	quality := aiTutorParseQualityResult(qualityRaw)
	status := aiTutorStatusInTrial
	if !quality.Approved || quality.Score < aiTutorPromotionThreshold {
		status = aiTutorStatusPreflightRejected
	}
	now := formatDBTime(e.now().UTC())
	record := aiTutorLessonRecord{
		ID:                aiTutorNewID("aitl"),
		LearningLanguage:  normalizeLearningLanguage(user.LearningLanguage),
		InterfaceLanguage: normalizeInterfaceLanguage(user.InterfaceLanguage),
		ExactLevel:        normalizeCEFRLevel(user.Level),
		LevelBand:         aiTutorLevelBand(user.Level),
		Theme:             payload.Theme,
		Status:            status,
		Payload:           payload,
		Fingerprint:       aiTutorFingerprint(payload),
		PreflightScore:    quality.Score,
		CreatedAt:         now,
		UpdatedAt:         now,
	}
	if err := e.store.saveAITutorQualityCheck(aiTutorQualityCheckRecord{
		ID:         aiTutorNewID("aitq"),
		LessonID:   record.ID,
		Kind:       "preflight",
		Score:      quality.Score,
		Approved:   quality.Approved,
		IssuesJSON: aiTutorJSON(quality.Issues),
		ResultJSON: qualityRaw,
		CreatedAt:  now,
	}); err != nil {
		return aiTutorLessonRecord{}, err
	}
	if status == aiTutorStatusPreflightRejected {
		return aiTutorLessonRecord{}, errors.New("generated lesson failed preflight")
	}
	return record, nil
}

func aiTutorTopicSeed(user userState, usedCount int) string {
	focus := strings.TrimSpace(user.LearningFocus)
	sequence := tutorLessonSequence(user) + usedCount
	if focus != "" {
		return fmt.Sprintf("%s; rotation %d", focus, sequence+1)
	}
	return fmt.Sprintf("daily life rotation %d", sequence+1)
}

func aiTutorLessonMatchesLearningFocus(lesson aiTutorLessonRecord, focus string) bool {
	focus = strings.TrimSpace(focus)
	if focus == "" {
		return true
	}
	haystack := strings.ToLower(strings.Join([]string{
		lesson.Theme,
		lesson.Payload.Theme,
		lesson.Payload.Title,
		lesson.Payload.LessonGoal,
		lesson.Payload.Story.TitleInterface,
		lesson.Payload.Story.StoryTitle,
	}, " "))
	words := strings.Fields(strings.ToLower(focus))
	significant := 0
	matches := 0
	for _, word := range words {
		word = strings.Trim(word, ".,;:!?()[]{}\"'")
		if len([]rune(word)) < 4 {
			continue
		}
		significant++
		if strings.Contains(haystack, word) {
			matches++
		}
	}
	if significant == 0 {
		return strings.Contains(haystack, strings.ToLower(focus))
	}
	return matches >= 1 && matches*2 >= significant
}

func aiTutorStageNeedsChecker(stage string) bool {
	switch stage {
	case aiTutorStageRetell, aiTutorStageQuestion1, aiTutorStageQuestion2, aiTutorStageQuestion3, aiTutorStageProduction:
		return true
	default:
		return false
	}
}

func (e *aiTutorEngine) checkFreeTextStage(ctx context.Context, user userState, lesson aiTutorLessonPayload, stage string, answer string) (string, error) {
	if e.ai == nil {
		return "", errors.New("ai tutor client is not configured")
	}
	language := userLearningLanguage(user)
	interfaceLanguage := userInterfaceLanguage(user)
	level := user.Level
	switch stage {
	case aiTutorStageRetell:
		return e.ai.complete(ctx, aiTutorRetellCheckPrompt(language, interfaceLanguage, level, lesson, answer), 0.2, 1200)
	case aiTutorStageQuestion1, aiTutorStageQuestion2, aiTutorStageQuestion3:
		index := map[string]int{aiTutorStageQuestion1: 0, aiTutorStageQuestion2: 1, aiTutorStageQuestion3: 2}[stage]
		if index >= len(lesson.ComprehensionQuestions) {
			return "", errors.New("question stage is out of range")
		}
		return e.ai.complete(ctx, aiTutorQuestionCheckPrompt(language, interfaceLanguage, level, lesson, lesson.ComprehensionQuestions[index], answer), 0.2, 1200)
	case aiTutorStageProduction:
		return e.ai.complete(ctx, aiTutorProductionCheckPrompt(language, interfaceLanguage, level, lesson, answer), 0.2, 1200)
	default:
		return "", errors.New("stage does not support AI checking")
	}
}

func (e *aiTutorEngine) finishAITutorLesson(ctx context.Context, user userState, lesson aiTutorLessonRecord, sessionID string) error {
	if lesson.Status != aiTutorStatusInTrial {
		return nil
	}
	if e.ai == nil {
		return errors.New("ai tutor client is not configured")
	}
	answers, err := e.store.aiTutorSessionAnswers(sessionID)
	if err != nil {
		return err
	}
	raw, err := e.ai.complete(ctx, aiTutorQualityPrompt(userLearningLanguage(user), userInterfaceLanguage(user), lesson.Payload, map[string]any{"session_id": sessionID, "answers": answers}, "post"), 0.1, 1200)
	if err != nil {
		return err
	}
	quality := aiTutorParseQualityResult(raw)
	status := aiTutorStatusRejected
	if quality.Approved && quality.Score >= aiTutorPromotionThreshold {
		status = aiTutorStatusApproved
	}
	if err := e.store.saveAITutorQualityCheck(aiTutorQualityCheckRecord{
		ID:         aiTutorNewID("aitq"),
		LessonID:   lesson.ID,
		SessionID:  sessionID,
		Kind:       "post",
		Score:      quality.Score,
		Approved:   quality.Approved,
		IssuesJSON: aiTutorJSON(quality.Issues),
		ResultJSON: raw,
		CreatedAt:  formatDBTime(e.now().UTC()),
	}); err != nil {
		return err
	}
	return e.store.updateAITutorLessonQuality(lesson.ID, status, quality.Score)
}

func aiTutorBuildStep(lesson aiTutorLessonPayload, stage string) aiTutorStep {
	lesson = normalizeAITutorLessonPayload(lesson)
	step := aiTutorStep{Stage: stage, Lesson: lesson}
	switch stage {
	case aiTutorStageStoryIntro:
		step.Kind = "story"
		step.Title = firstNonEmpty(lesson.Story.TitleInterface, lesson.Story.StoryTitle, aiTutorCleanGeneratedLabel(lesson.Title), aiTutorLocalizedStepTitle(lesson.InterfaceLanguage, stage))
		step.Instruction = firstNonEmpty(aiTutorCleanGeneratedInstruction(lesson.LessonGoal), aiTutorDefaultStoryInstruction(lesson.InterfaceLanguage))
	case aiTutorStageRetell:
		step.Kind = "free_text"
		step.Title = aiTutorLocalizedStepTitle(lesson.InterfaceLanguage, stage)
		step.Instruction = firstNonEmpty(aiTutorCleanGeneratedInstruction(lesson.RetellTask.InstructionInterface), aiTutorDefaultRetellInstruction(lesson.InterfaceLanguage))
	case aiTutorStageQuestion1, aiTutorStageQuestion2, aiTutorStageQuestion3:
		index := map[string]int{aiTutorStageQuestion1: 0, aiTutorStageQuestion2: 1, aiTutorStageQuestion3: 2}[stage]
		step.Kind = "free_text"
		step.Title = "Question " + itoa(index+1)
		if index < len(lesson.ComprehensionQuestions) {
			question := lesson.ComprehensionQuestions[index]
			step.Question = &question
			step.Instruction = question.QuestionTarget
		}
	case aiTutorStageProduction:
		step.Kind = "free_text"
		step.Title = aiTutorLocalizedStepTitle(lesson.InterfaceLanguage, stage)
		step.Instruction = firstNonEmpty(aiTutorCleanGeneratedInstruction(lesson.ProductionTask.InstructionInterface), aiTutorDefaultProductionInstruction(lesson.InterfaceLanguage, lesson.ProductionTask.RequiredWordCount))
	case aiTutorStageLessonFeedback:
		step.Kind = "rating"
		step.Title = "Lesson feedback"
		step.Instruction = "How did this lesson feel?"
		step.Options = aiTutorOptions("easy", "good", "hard", "bad")
	case aiTutorStageReviewSchedule:
		step.Kind = "review"
		step.Title = "Review"
		step.Instruction = "Choose review time."
		step.Options = aiTutorOptions("tomorrow", "3_days", "1_week", "no_review")
	case aiTutorStageComplete:
		step.Kind = "complete"
		step.Title = "Complete"
		step.Instruction = "Lesson complete."
	default:
		if index, ok := aiTutorStageIndex(stage, "word_learn_"); ok && index < len(lesson.Words) {
			word := lesson.Words[index]
			step.Kind = "word_learn"
			step.Title = word.Target
			step.Instruction = word.InterfaceTranslation
			step.Word = &word
		} else if index, ok := aiTutorStageIndex(stage, "word_recall_"); ok && index < len(lesson.Words) {
			word := lesson.Words[index]
			step.Kind = "word_recall"
			step.Title = word.InterfaceTranslation
			step.Instruction = "Recall the target word."
			step.Word = &word
			step.Options = aiTutorRecallOptions(lesson.Words, index)
		}
	}
	return step
}

func aiTutorLocalizedStepTitle(interfaceLanguage string, stage string) string {
	ru := normalizeInterfaceLanguage(interfaceLanguage) == "ru"
	switch stage {
	case aiTutorStageStoryIntro:
		if ru {
			return "История"
		}
		return "Story"
	case aiTutorStageRetell:
		if ru {
			return "Пересказ"
		}
		return "Retell"
	case aiTutorStageProduction:
		if ru {
			return "Письмо"
		}
		return "Writing"
	default:
		return strings.ReplaceAll(stage, "_", " ")
	}
}

func aiTutorOptions(values ...string) []aiTutorStepOption {
	options := make([]aiTutorStepOption, 0, len(values))
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value != "" {
			options = append(options, aiTutorStepOption{ID: value, Text: strings.ReplaceAll(value, "_", " ")})
		}
	}
	return options
}

func aiTutorRecallOptions(words []aiTutorWord, correctIndex int) []aiTutorStepOption {
	if correctIndex < 0 || correctIndex >= len(words) {
		return nil
	}
	correct := words[correctIndex]
	options := []aiTutorStepOption{{ID: correct.ID, Text: correct.Target, Correct: true}}
	for index, word := range words {
		if index == correctIndex || strings.EqualFold(word.ID, correct.ID) || strings.EqualFold(word.Target, correct.Target) {
			continue
		}
		options = append(options, aiTutorStepOption{ID: word.ID, Text: word.Target})
		if len(options) >= 4 {
			break
		}
	}
	for len(options) < 4 {
		id := "distractor_" + itoa(len(options)+1)
		options = append(options, aiTutorStepOption{ID: id, Text: "Option " + itoa(len(options)+1)})
	}
	aiTutorShuffleOptions(options, correct.ID+"|"+itoa(correctIndex))
	return options
}

func aiTutorShuffleOptions(options []aiTutorStepOption, seed string) {
	if len(options) < 2 {
		return
	}
	state := uint32(2166136261)
	for _, char := range seed {
		state ^= uint32(char)
		state *= 16777619
	}
	for index := len(options) - 1; index > 0; index-- {
		state = state*1664525 + 1013904223
		swap := int(state % uint32(index+1))
		options[index], options[swap] = options[swap], options[index]
	}
}

func aiTutorNextStage(stage string) string {
	stages := aiTutorCanonicalStages()
	for index, current := range stages {
		if current == stage && index+1 < len(stages) {
			return stages[index+1]
		}
	}
	return aiTutorStageComplete
}

func aiTutorReviewDueAt(now time.Time, interval string) string {
	switch strings.TrimSpace(interval) {
	case "tomorrow":
		return formatDBTime(now.AddDate(0, 0, 1))
	case "3_days":
		return formatDBTime(now.AddDate(0, 0, 3))
	case "1_week":
		return formatDBTime(now.AddDate(0, 0, 7))
	default:
		return ""
	}
}

func aiTutorStageIndex(stage string, prefix string) (int, bool) {
	if !strings.HasPrefix(stage, prefix) {
		return 0, false
	}
	value, err := strconv.Atoi(strings.TrimPrefix(stage, prefix))
	if err != nil || value <= 0 {
		return 0, false
	}
	return value - 1, true
}

func aiTutorParseQualityResult(raw string) aiTutorQualityResult {
	var result aiTutorQualityResult
	_ = json.Unmarshal([]byte(strings.TrimSpace(raw)), &result)
	if result.Score > 0 && result.Score <= 10 {
		result.Score *= 10
	}
	return result
}

func aiTutorNewID(prefix string) string {
	var bytes [8]byte
	if _, err := rand.Read(bytes[:]); err != nil {
		return prefix + "-" + itoa(int(time.Now().UnixNano()))
	}
	return prefix + "-" + hex.EncodeToString(bytes[:])
}
