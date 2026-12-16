package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	lessonTextTransferCapability = "lesson-text-transfer-v1"
	lessonTextTransferFamily     = "internal:lesson-text-transfer:"
	lessonTextTransferPrefix     = lessonTextTransferFamily + "v1:"
	lessonTextTransferLanguage   = lessonTextTransferFamily + "en"
	lessonTextTransferRule       = "en-a2-go-museum-monday-v1"
	lessonTextTransferDelay      = 24 * time.Hour
	lessonTextTransferProofTTL   = 15 * time.Minute
)

type lessonTextTransferActor struct {
	id         int64
	credential string
	secret     []byte
}

type lessonTextTransferToken struct {
	claim   string
	expires int64
	proof   []byte
}

type lessonTextTransferEnrollment struct {
	Proof    string    `json:"enrollment_proof"`
	OriginID string    `json:"origin_review_id"`
	Expires  time.Time `json:"expires_at"`
}

type lessonTextTransferAction struct {
	Challenge string    `json:"challenge_id"`
	Expires   time.Time `json:"expires_at"`
	Level     string    `json:"level"`
	Prompt    string    `json:"instruction"`
}

type lessonTextTransferResult struct {
	Outcome  string `json:"outcome"`
	Feedback string `json:"feedback"`
}

func isInternalLessonTextTransferID(id string) bool {
	return strings.HasPrefix(id, lessonTextTransferFamily)
}

func lessonTextTransferVersion(entry mistakeEntry) string {
	fields, _ := json.Marshal([3]string{lessonTextTransferRule, mistakeLearningReviewID(entry), entry.Explanation})
	return fmt.Sprintf("%x", sha256.Sum256(fields))
}

func lessonTextTransferRecordID(entry mistakeEntry) string {
	return lessonTextTransferPrefix + lessonTextTransferVersion(entry)
}

func transferLowerHex(value string, size int) bool {
	if len(value) != size || value != strings.ToLower(value) {
		return false
	}
	_, err := hex.DecodeString(value)
	return err == nil
}

func validLessonTextTransferOriginID(id string) bool {
	hash, ok := strings.CutPrefix(id, "mistake:")
	return ok && transferLowerHex(hash, 2*sha256.Size)
}

func (a lessonTextTransferActor) signature(purpose string, fields ...string) []byte {
	mac := hmac.New(sha256.New, a.secret)
	fmt.Fprintf(mac, "%s\x00%s\x00%d\x00%d:%s", purpose, lessonTextTransferRule, a.id, len(a.credential), a.credential)
	for _, field := range fields {
		fmt.Fprintf(mac, "\x00%d:%s", len(field), field)
	}
	return mac.Sum(nil)
}

func (t lessonTextTransferToken) encode() string {
	return t.claim + "." + strconv.FormatInt(t.expires, 10) + "." + hex.EncodeToString(t.proof)
}

func parseLessonTextTransferToken(raw string, claimLength int, now time.Time) (lessonTextTransferToken, bool) {
	var token lessonTextTransferToken
	if len(raw) > 180 {
		return token, false
	}
	parts := strings.Split(raw, ".")
	if len(parts) != 3 || !transferLowerHex(parts[0], claimLength) || !transferLowerHex(parts[2], sha256.Size*2) {
		return token, false
	}
	expires, err := strconv.ParseInt(parts[1], 10, 64)
	if err != nil || expires <= now.Unix() || expires > now.Add(lessonTextTransferProofTTL).Unix() {
		return token, false
	}
	proof, err := hex.DecodeString(parts[2])
	return lessonTextTransferToken{claim: parts[0], expires: expires, proof: proof}, err == nil
}

func lessonTextTransferEnrollmentToken(actor lessonTextTransferActor, source *ordinaryLessonTextRetrySource, origin mistakeEntry) lessonTextTransferToken {
	token := lessonTextTransferToken{claim: source.AttemptID, expires: source.ExpiresAt}
	token.proof = actor.signature("p2-enroll-v1", token.claim, strconv.FormatInt(token.expires, 10),
		mistakeLearningReviewID(origin), lessonTextTransferVersion(origin), source.Language, source.Interface,
		hex.EncodeToString(source.proof(actor.secret, actor.id, actor.credential)))
	return token
}

func lessonTextTransferActionToken(actor lessonTextTransferActor, originID, version, iface, enrollment string, expiry int64) lessonTextTransferToken {
	token := lessonTextTransferToken{claim: version, expires: expiry}
	token.proof = actor.signature("p2-action-v1", originID, version, "en", iface, enrollment, strconv.FormatInt(expiry, 10))
	return token
}

func lessonTextTransferDue(marker mistakeTransferRecord) time.Time {
	if marker.Language != lessonTextTransferLanguage {
		return time.Time{}
	}
	enrolled := parseDBTime(marker.CorrectedAt)
	if enrolled.IsZero() {
		return time.Time{}
	}
	return enrolled.Add(lessonTextTransferDelay)
}

func lessonTextTransferLocale(language, iface string) bool {
	return language == "en" && (iface == "en" || iface == "ru")
}

func lessonTextTransferInstruction(iface string) string {
	if iface == "ru" {
		return "Напишите другу по-английски: в понедельник вы сходили в музей."
	}
	return "Tell a friend in English that you went to a museum on Monday."
}

func evaluateLessonTextTransfer(iface, text string) lessonTextTransferResult {
	switch normalizeOrdinaryLessonRetrySentence(text) {
	case "i went to the museum on monday", "on monday, i went to the museum", "on monday i went to the museum",
		"i went to a museum on monday", "on monday, i went to a museum", "on monday i went to a museum":
		if iface == "ru" {
			return lessonTextTransferResult{"accepted", "Вы сказали, что в понедельник сходили в музей, и использовали went."}
		}
		return lessonTextTransferResult{"accepted", "You used went and said that you visited a museum on Monday."}
	default:
		if iface == "ru" {
			return lessonTextTransferResult{"not_checked", "Эта тренировка проверяет только несколько формулировок. Сравните с примером: I went to the museum on Monday."}
		}
		return lessonTextTransferResult{"not_checked", "This practice checks only a few versions. Compare with: I went to the museum on Monday."}
	}
}

func (api *webAPI) lessonTextTransferEnabled(r *http.Request) bool {
	return api.cfg.LessonTextTransferExperiment && r.URL.Query().Get("cap") == lessonTextTransferCapability
}

func (api *webAPI) lessonTextTransferActor(r *http.Request, id int64) (lessonTextTransferActor, bool) {
	cookie, err := r.Cookie(webSessionCookieName)
	if id == 0 || err != nil || len(api.sessionSecret) == 0 {
		return lessonTextTransferActor{}, false
	}
	return lessonTextTransferActor{id, cookie.Value, api.sessionSecret}, true
}

func (api *webAPI) offerLessonTextTransferEnrollment(r *http.Request, id int64, source *ordinaryLessonTextRetrySource) *lessonTextTransferEnrollment {
	if !api.lessonTextTransferEnabled(r) {
		return nil
	}
	actor, ok := api.lessonTextTransferActor(r, id)
	s, storageOK := api.bot.store.(lessonTextTransferStorage)
	entry, valid := source.retryCorrection()
	if !ok || !storageOK || !valid || entry.AddedAt.IsZero() {
		return nil
	}
	present, err := s.lessonTextTransferOriginPresent(id, entry)
	if err != nil || !present {
		return nil // Never fail an already accepted P1 check.
	}
	token := lessonTextTransferEnrollmentToken(actor, source, entry)
	return &lessonTextTransferEnrollment{token.encode(), mistakeLearningReviewID(entry), time.Unix(token.expires, 0).UTC()}
}

func (api *webAPI) attachLessonTextTransferActions(r *http.Request, user userState, items []learningReviewItem, now time.Time) bool {
	if !api.lessonTextTransferEnabled(r) || !lessonTextTransferLocale(user.LearningLanguage, user.InterfaceLanguage) || lessonTextTransferLegacyActive(user.Mode) {
		return false
	}
	actor, ok := api.lessonTextTransferActor(r, user.TelegramID)
	s, storageOK := api.bot.store.(lessonTextTransferStorage)
	if !ok || !storageOK {
		return false
	}
	markers, err := s.listLessonTextTransferMarkers(actor.id)
	if err != nil || len(markers) == 0 {
		return false // Generic queue remains available.
	}
	actions := make(map[string]*lessonTextTransferAction)
	for _, entry := range mistakesForLanguage(user) {
		marker, enrolled := markers[lessonTextTransferRecordID(entry)]
		due := lessonTextTransferDue(marker)
		if !enrolled || due.IsZero() || now.Before(due) || marker.CompletedAt != "" {
			continue
		}
		originID := mistakeLearningReviewID(entry)
		expires := now.Add(lessonTextTransferProofTTL).Unix()
		token := lessonTextTransferActionToken(actor, originID, lessonTextTransferVersion(entry), user.InterfaceLanguage, marker.CorrectedAt, expires)
		actions[originID] = &lessonTextTransferAction{token.encode(), time.Unix(expires, 0).UTC(), "A2", lessonTextTransferInstruction(user.InterfaceLanguage)}
	}
	attached := false
	for i := range items {
		if items[i].Source == "mistake" && actions[items[i].ID] != nil {
			items[i].TextTransfer = actions[items[i].ID]
			attached = true
		}
	}
	return attached
}

func decodeLessonTextTransfer(w http.ResponseWriter, r *http.Request, dest any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	defer r.Body.Close()
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if decoder.Decode(dest) != nil || decoder.Decode(new(any)) != io.EOF {
		writeAPIErrorCode(w, http.StatusBadRequest, "invalid_text_transfer", "Invalid text transfer request.")
		return false
	}
	return true
}

func lessonTextTransferUnavailable(w http.ResponseWriter) {
	writeAPIErrorCode(w, http.StatusConflict, "text_transfer_unavailable", "This text practice is no longer available.")
}

func (api *webAPI) lessonTextTransferEntry(w http.ResponseWriter, r *http.Request) (lessonTextTransferActor, lessonTextTransferStorage, bool) {
	w.Header().Set("Cache-Control", "no-store")
	if !api.lessonTextTransferEnabled(r) {
		writeAPIErrorCode(w, http.StatusNotFound, "text_transfer_unavailable", "This text practice is not available.")
		return lessonTextTransferActor{}, nil, false
	}
	if !allowMethod(w, r, http.MethodPost) {
		return lessonTextTransferActor{}, nil, false
	}
	id, verified := api.sessionUserID(r)
	actor, ok := api.lessonTextTransferActor(r, id)
	if !verified || !ok {
		api.writeCurrentUserError(w, errWebAuthRequired)
		return lessonTextTransferActor{}, nil, false
	}
	s, ok := api.bot.store.(lessonTextTransferStorage)
	if !ok {
		lessonTextTransferUnavailable(w)
		return actor, nil, false
	}
	return actor, s, true
}

func (api *webAPI) handleLessonTextTransferEnroll(w http.ResponseWriter, r *http.Request) {
	actor, s, ok := api.lessonTextTransferEntry(w, r)
	if !ok {
		return
	}
	var req struct {
		Proof    string `json:"enrollment_proof"`
		OriginID string `json:"origin_review_id"`
	}
	if !decodeLessonTextTransfer(w, r, &req) {
		return
	}
	now := time.Now().UTC()
	token, ok := parseLessonTextTransferToken(req.Proof, 32, now)
	if !ok || !validLessonTextTransferOriginID(req.OriginID) {
		lessonTextTransferUnavailable(w)
		return
	}
	due, err := s.enrollLessonTextTransfer(actor, req.OriginID, token, now)
	if err != nil {
		writeAPIErrorCode(w, http.StatusServiceUnavailable, "text_transfer_busy", "Text practice is temporarily unavailable.")
		return
	}
	if due.IsZero() {
		lessonTextTransferUnavailable(w)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": "scheduled", "due_at": due})
}

func (api *webAPI) handleLessonTextTransferCheck(w http.ResponseWriter, r *http.Request) {
	actor, s, ok := api.lessonTextTransferEntry(w, r)
	if !ok {
		return
	}
	var req struct {
		Challenge string `json:"challenge_id"`
		OriginID  string `json:"origin_review_id"`
		Text      string `json:"text"`
	}
	if !decodeLessonTextTransfer(w, r, &req) {
		return
	}
	now := time.Now().UTC()
	token, ok := parseLessonTextTransferToken(req.Challenge, sha256.Size*2, now)
	if !ok || !validLessonTextTransferOriginID(req.OriginID) || strings.TrimSpace(req.Text) == "" || utf8.RuneCountInString(req.Text) > 200 {
		lessonTextTransferUnavailable(w)
		return
	}
	result, err := s.checkLessonTextTransfer(actor, req.OriginID, token, req.Text, now)
	if err != nil {
		writeAPIErrorCode(w, http.StatusServiceUnavailable, "text_transfer_busy", "Text practice is temporarily unavailable.")
		return
	}
	if result.Outcome == "" {
		lessonTextTransferUnavailable(w)
		return
	}
	writeJSON(w, http.StatusOK, result)
}
