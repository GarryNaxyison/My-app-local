package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	ordinaryLessonAttemptHeader = "X-Neriva-Lesson-Attempt"
	ordinaryLessonReceiptTTL    = 15 * time.Minute
	ordinaryLessonReceiptLimit  = 128 << 10
)

type ordinaryLessonFeedback struct {
	Feedback            string                   `json:"feedback"`
	Transcript          string                   `json:"transcript"`
	FromVoice           bool                     `json:"from_voice"`
	Pronunciation       *pronunciationAssessment `json:"pronunciation"`
	Mistakes            []mistakeEntry           `json:"mistakes"`
	CorrectionAudioText string                   `json:"correction_audio_text"`
}

type ordinaryLessonReceipt struct {
	AttemptID   string          `json:"attempt_id"`
	Language    string          `json:"language"`
	Interface   string          `json:"interface"`
	Fingerprint string          `json:"fingerprint"`
	Result      json.RawMessage `json:"result"`
	ExpiresAt   int64           `json:"expires_at"`
}

func newOrdinaryLessonAttemptID() (string, error) {
	var nonce [16]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(nonce[:]), nil
}

func validOrdinaryLessonAttemptID(id string) bool {
	if len(id) != 32 || id != strings.ToLower(id) {
		return false
	}
	_, err := hex.DecodeString(id)
	return err == nil
}

type ordinaryLessonInput struct {
	text       string
	voiceBytes []byte
	format     string
}

func readOrdinaryLessonInput(w http.ResponseWriter, r *http.Request) (ordinaryLessonInput, bool) {
	if !isMultipartRequest(r) {
		r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
		var req struct {
			Text string `json:"text"`
		}
		if !decodeJSONRequest(w, r, &req) {
			return ordinaryLessonInput{}, false
		}
		return ordinaryLessonInput{text: strings.TrimSpace(req.Text)}, true
	}
	r.Body = http.MaxBytesReader(w, r.Body, webMaxVoiceUploadBytes+webMaxMultipartOverhead)
	if err := r.ParseMultipartForm(webMaxVoiceUploadBytes); err != nil {
		writeAPIError(w, http.StatusBadRequest, "Could not read voice answer form.")
		return ordinaryLessonInput{}, false
	}
	if r.MultipartForm != nil {
		defer r.MultipartForm.RemoveAll()
	}
	text := strings.TrimSpace(r.FormValue("text"))
	voice, name, err := readOptionalUploadedFile(r, "voice", webMaxVoiceUploadBytes)
	if err != nil {
		writeAPIError(w, http.StatusBadRequest, err.Error())
		return ordinaryLessonInput{}, false
	}
	var format string
	if len(voice) != 0 {
		format = audioUploadFormat(name, http.DetectContentType(voice))
	}
	return ordinaryLessonInput{text: text, voiceBytes: voice, format: format}, true
}

func (input ordinaryLessonInput) fingerprint(secret []byte, id int64, attempt string) string {
	mac := hmac.New(sha256.New, secret)
	fmt.Fprintf(mac, "ordinary-lesson-v1\x00%d\x00%s\x00", id, attempt)
	if len(input.voiceBytes) != 0 {
		mac.Write([]byte("voice\x00" + input.format + "\x00"))
		mac.Write(input.voiceBytes)
	} else {
		mac.Write([]byte("text\x00" + input.text))
	}
	return hex.EncodeToString(mac.Sum(nil))
}

func (api *webAPI) writeOrdinaryLessonFeedback(w http.ResponseWriter, r *http.Request, user userState, attempt string, result ordinaryLessonFeedback, promotedTo string, replayed bool) {
	payload := map[string]any{
		"feedback": result.Feedback, "transcript": result.Transcript, "from_voice": result.FromVoice,
		"pronunciation": pronunciationAssessmentDTO(result.Pronunciation), "mistakes": result.Mistakes,
		"correction_audio_text": result.CorrectionAudioText, "promoted_to": promotedTo, "replayed": replayed,
		"user": api.userDTO(user),
	}
	if challenge := api.offerOrdinaryLessonTextRetry(r, user, attempt, result); challenge != nil {
		w.Header().Set("Cache-Control", "no-store")
		payload["text_retry"] = challenge
	}
	writeJSON(w, http.StatusOK, payload)
}

func (s *sqliteStore) loadOrdinaryLessonReceipt(user userState, attempt string, now time.Time) (*ordinaryLessonReceipt, error) {
	var receipt ordinaryLessonReceipt
	receipt.AttemptID, receipt.Language, receipt.Interface = attempt, user.LearningLanguage, user.InterfaceLanguage
	err := s.db.QueryRow(`SELECT fingerprint,result_json,expires_at FROM ordinary_lesson_receipts
		WHERE telegram_id=? AND attempt_id=? AND learning_language=? AND interface_language=? AND expires_at>?`,
		user.TelegramID, attempt, user.LearningLanguage, user.InterfaceLanguage, now.Unix()).
		Scan(&receipt.Fingerprint, &receipt.Result, &receipt.ExpiresAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &receipt, nil
}

func (s *jsonStore) loadOrdinaryLessonReceipt(user userState, attempt string, now time.Time) (*ordinaryLessonReceipt, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	receipt := s.users[user.TelegramID].LastLessonReceipt
	if receipt == nil || receipt.AttemptID != attempt || receipt.Language != user.LearningLanguage ||
		receipt.Interface != user.InterfaceLanguage || receipt.ExpiresAt <= now.Unix() {
		return nil, nil
	}
	return receipt, nil
}

func (s *sqliteStore) pruneOrdinaryLessonReceipts(now time.Time) error {
	_, err := s.db.Exec(`DELETE FROM ordinary_lesson_receipts WHERE expires_at<=?`, now.Unix())
	return err
}

func (s *jsonStore) pruneOrdinaryLessonReceipts(now time.Time) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	expired := make(map[int64]*ordinaryLessonReceipt)
	for id, user := range s.users {
		if receipt := user.LastLessonReceipt; receipt != nil && receipt.ExpiresAt <= now.Unix() {
			expired[id] = receipt
			user.LastLessonReceipt = nil
			s.users[id] = user
		}
	}
	if len(expired) == 0 {
		return nil
	}
	if err := s.saveOrdinaryLessonUsersLocked(); err != nil {
		for id, receipt := range expired {
			user := s.users[id]
			user.LastLessonReceipt = receipt
			s.users[id] = user
		}
		return err
	}
	return nil
}

func runOrdinaryLessonReceiptCleanup(ctx context.Context, s store) {
	cleanup := func() {
		if err := s.pruneOrdinaryLessonReceipts(time.Now().UTC()); err != nil {
			log.Printf("ordinary lesson receipt cleanup: %v", err)
		}
	}
	cleanup()
	ticker := time.NewTicker(5 * time.Minute)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			cleanup()
		}
	}
}

// Replace the JSON snapshot only after its data is written successfully. The
// receipt and counters must survive a normal reopen as one document.
func (s *jsonStore) saveOrdinaryLessonUsersLocked() error {
	data, err := json.MarshalIndent(s.users, "", "  ")
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(s.path), ".neriva-lesson-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err = tmp.Write(data); err == nil {
		err = tmp.Sync()
	}
	if closeErr := tmp.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	return os.Rename(tmp.Name(), s.path)
}

func (r *ordinaryLessonReceipt) matches(user userState) bool {
	return r == nil || (validOrdinaryLessonAttemptID(r.AttemptID) && r.AttemptID == user.LastLessonAttemptID &&
		r.Language == user.LearningLanguage && r.Interface == user.InterfaceLanguage &&
		len(r.Fingerprint) == sha256.Size*2 && len(r.Result) <= ordinaryLessonReceiptLimit && json.Valid(r.Result))
}
