package main

import (
	"context"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"errors"
	"net/http"
	"strconv"
	"strings"
)

var errTutorResumeUnavailable = errors.New("AI Tutor session not found")

// Existing authenticated profile only: discovery must not provision, refresh,
// or otherwise write the learner profile.
func readTutorResumeUser(api *webAPI, r *http.Request) (userState, error) {
	if api == nil || api.bot == nil || api.bot.store == nil {
		return userState{}, errWebAccountUnavailable
	}
	s, ok := api.bot.store.(*sqliteStore)
	if !ok {
		return userState{}, errWebAccountUnavailable
	}
	// Same cookie format, nonce and signature primitive as sessionUserID.
	// This read-only route separates store failure from invalid credentials.
	cookie, err := r.Cookie(webSessionCookieName)
	if err != nil {
		return userState{}, errWebAuthRequired
	}
	parts := strings.Split(cookie.Value, ".")
	if len(parts) != 2 {
		return userState{}, errWebAuthRequired
	}
	id, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil || id == 0 {
		return userState{}, errWebAuthRequired
	}
	signature, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil || len(signature) != 32 {
		return userState{}, errWebAuthRequired
	}
	account, found, err := s.getWebAccountByUserID(id)
	if err != nil {
		return userState{}, err
	}
	if !found || subtle.ConstantTimeCompare(signature, api.signSessionID(sessionSignatureInput(parts[0], account.SessionNonce))) != 1 {
		return userState{}, errWebAuthRequired
	}
	user, found, err := s.getUser(id)
	if err != nil {
		return userState{}, err
	}
	if !found {
		return userState{}, errWebAuthRequired
	}
	return user, nil
}

func tutorResumeMatchesContext(lesson aiTutorLessonRecord, user userState) bool {
	return strings.TrimSpace(lesson.LearningLanguage) != "" && strings.TrimSpace(lesson.InterfaceLanguage) != "" &&
		normalizeLearningLanguage(lesson.LearningLanguage) == normalizeLearningLanguage(user.LearningLanguage) &&
		normalizeInterfaceLanguage(lesson.InterfaceLanguage) == normalizeInterfaceLanguage(user.InterfaceLanguage) &&
		aiTutorLevelBand(lesson.LevelBand) == aiTutorLevelBand(user.Level) &&
		aiTutorLessonMatchesLearningFocus(lesson, user.LearningFocus)
}

// Select a matching active Web session and its persisted feedback in one
// read-only transaction. No generation, stage transition, rewards or writes.
func (s *sqliteStore) resumeTutorSession(ctx context.Context, user userState, sessionID string, discover bool) (aiTutorResult, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return aiTutorResult{}, err
	}
	defer tx.Rollback()
	const selectCols = `SELECT
		s.id,s.telegram_id,s.lesson_id,s.surface,s.current_stage,s.status,s.started_at,s.completed_at,s.updated_at,
		l.id,l.learning_language,l.interface_language,l.exact_level,l.level_band,l.theme,l.status,
		l.payload_json,l.fingerprint,l.preflight_score,l.post_score,l.completion_count,l.average_rating,l.created_at,l.updated_at
		FROM ai_tutor_sessions s JOIN ai_tutor_lessons l ON l.id=s.lesson_id`
	var session aiTutorSessionRecord
	var lesson aiTutorLessonRecord
	if discover {
		rows, err := tx.QueryContext(ctx, selectCols+` WHERE s.telegram_id=? AND s.surface='web' AND s.status=?
			AND COALESCE(NULLIF(s.completed_at,''),'')='' AND s.current_stage<>?
			AND l.learning_language=? AND l.interface_language=? AND l.level_band=? AND l.fingerprint LIKE ?
			ORDER BY COALESCE(NULLIF(s.updated_at,''),s.started_at) DESC,s.id DESC`,
			user.TelegramID, aiTutorSessionActive, aiTutorStageComplete, normalizeLearningLanguage(user.LearningLanguage), normalizeInterfaceLanguage(user.InterfaceLanguage), aiTutorLevelBand(user.Level), aiTutorFingerprintPrefix+"%")
		if err != nil {
			return aiTutorResult{}, err
		}
		found := false
		for rows.Next() {
			session, lesson, err = scanAITutorSessionWithLesson(rows)
			if err != nil {
				rows.Close()
				return aiTutorResult{}, err
			}
			if tutorResumeMatchesContext(lesson, user) {
				found = true
				break
			}
		}
		err = rows.Err()
		closeErr := rows.Close()
		if err != nil {
			return aiTutorResult{}, err
		}
		if closeErr != nil {
			return aiTutorResult{}, closeErr
		}
		if !found {
			return aiTutorResult{}, errTutorResumeUnavailable
		}
	} else {
		if strings.TrimSpace(sessionID) == "" {
			return aiTutorResult{}, errTutorResumeUnavailable
		}
		session, lesson, err = scanAITutorSessionWithLesson(tx.QueryRowContext(ctx, selectCols+" WHERE s.id=? AND s.telegram_id=?", sessionID, user.TelegramID))
		if errors.Is(err, sql.ErrNoRows) {
			return aiTutorResult{}, errTutorResumeUnavailable
		}
		if err != nil {
			return aiTutorResult{}, err
		}
		if !aiTutorSessionIsCompleted(session) && !tutorResumeMatchesContext(lesson, user) {
			return aiTutorResult{}, errTutorResumeUnavailable
		}
	}
	result := aiTutorResult{Session: session, Lesson: lesson, NextStep: aiTutorBuildStep(lesson.Payload, session.CurrentStage), Restored: true}
	stage := session.CurrentStage
	candidates := make([]string, 0, 2)
	if aiTutorStageNeedsChecker(stage) {
		candidates = append(candidates, stage)
	}
	if stage == aiTutorStageReviewSchedule || stage == aiTutorStageComplete {
		candidates = append(candidates, aiTutorStageProduction)
	} else {
		for _, prev := range aiTutorCanonicalStages() {
			if prev != stage && aiTutorStageNeedsChecker(prev) && aiTutorNextStage(prev) == stage {
				candidates = append(candidates, prev)
				break
			}
		}
	}
	for _, candidate := range candidates {
		var raw string
		var correct bool
		err = tx.QueryRowContext(ctx, `SELECT a.feedback_json,a.correct FROM ai_tutor_answers a
			JOIN ai_tutor_sessions o ON o.id=a.session_id WHERE o.telegram_id=? AND a.session_id=? AND a.stage=?`, session.TelegramID, session.ID, candidate).Scan(&raw, &correct)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return aiTutorResult{}, err
		}
		if strings.TrimSpace(raw) == "" || len(raw) > 64<<10 || (candidate == stage && correct) || (candidate != stage && !correct) {
			continue
		}
		verdict, valid := aiTutorCheckerDecision(raw)
		if !valid || verdict != correct {
			continue
		}
		result.Feedback = aiTutorFeedback{OK: correct, Message: aiTutorCheckerFeedbackMessage(candidate, raw), JSON: raw}
		result.FeedbackStage = candidate
		break
	}
	return result, nil
}
