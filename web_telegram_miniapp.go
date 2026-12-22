package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"
)

const telegramMiniAppMaxInitData = 16384
const telegramMiniAppMaxBody = 100 * 1024
const telegramMiniAppProofLifetime = 5 * time.Minute
const telegramMiniAppFutureSkew = 30 * time.Second

// Keep the short-lived anti-replay record free of raw initData and user identifiers.
// The digest is the verified binary Telegram HMAC, not the originally encoded URL.
const telegramMiniAppReplaySchema = `CREATE TABLE IF NOT EXISTS telegram_miniapp_replay (
	proof BLOB PRIMARY KEY NOT NULL CHECK(length(proof)=32),
	expires_at INTEGER NOT NULL
)`

type telegramMiniAppProof struct {
	userID    int64
	digest    []byte
	expiresAt int64
}

var errTelegramMiniAppProof = errors.New("invalid or expired Telegram launch")

// Telegram Mini Apps use a different key derivation from the Login Widget.
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
func validateTelegramMiniAppProof(raw string, botToken string, now time.Time) (telegramMiniAppProof, error) {
	fail := func() (telegramMiniAppProof, error) { return telegramMiniAppProof{}, errTelegramMiniAppProof }
	if raw == "" || len(raw) > telegramMiniAppMaxInitData || botToken == "" {
		return fail()
	}
	values, err := url.ParseQuery(raw)
	if err != nil {
		return fail()
	}
	var keys []string
	for key, v := range values {
		if len(v) != 1 || key == "" {
			return fail()
		}
		for _, c := range key {
			if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '_') {
				return fail()
			}
		}
		// Unescaped line breaks would permit ambiguous concatenated signed fields.
		if strings.ContainsAny(v[0], "\r\n") {
			return fail()
		}
		if key != "hash" {
			keys = append(keys, key)
		}
	}
	digest, err := hex.DecodeString(values.Get("hash"))
	if err != nil || len(digest) != sha256.Size {
		return fail()
	}
	sort.Strings(keys)
	lines := make([]string, 0, len(keys))
	for _, key := range keys {
		lines = append(lines, key+"="+values.Get(key))
	}
	derivation := hmac.New(sha256.New, []byte("WebAppData"))
	derivation.Write([]byte(botToken))
	sig := hmac.New(sha256.New, derivation.Sum(nil))
	sig.Write([]byte(strings.Join(lines, "\n")))
	if !hmac.Equal(digest, sig.Sum(nil)) {
		return fail()
	}
	authDate, err := strconv.ParseInt(values.Get("auth_date"), 10, 64)
	if err != nil || authDate <= now.Add(-telegramMiniAppProofLifetime).Unix() || authDate > now.Add(telegramMiniAppFutureSkew).Unix() {
		return fail()
	}
	fields, err := readTelegramMiniAppJSONFields(strings.NewReader(values.Get("user")))
	if err != nil {
		return fail()
	}
	var id int64
	if err = json.Unmarshal(fields["id"], &id); err != nil || id <= 0 {
		return fail()
	}
	return telegramMiniAppProof{userID: id, digest: digest, expiresAt: authDate + int64(telegramMiniAppProofLifetime/time.Second)}, nil
}

// Decode once, reject duplicate keys and trailing data. This is used both for
// the exact request envelope and for signed JSON user data, whose ID must be unique.
func readTelegramMiniAppJSONFields(r io.Reader) (map[string]json.RawMessage, error) {
	d := json.NewDecoder(r)
	first, err := d.Token()
	if err != nil {
		return nil, err
	}
	if first != json.Delim('{') {
		return nil, errTelegramMiniAppProof
	}
	fields := map[string]json.RawMessage{}
	for d.More() {
		token, err := d.Token()
		if err != nil {
			return nil, err
		}
		key, ok := token.(string)
		if !ok {
			return nil, errTelegramMiniAppProof
		}
		if _, exists := fields[key]; exists {
			return nil, errTelegramMiniAppProof
		}
		var value json.RawMessage
		if err = d.Decode(&value); err != nil {
			return nil, err
		}
		fields[key] = value
	}
	last, err := d.Token()
	if err != nil {
		return nil, err
	}
	if last != json.Delim('}') {
		return nil, errTelegramMiniAppProof
	}
	var trailing json.RawMessage
	if err = d.Decode(&trailing); err != io.EOF {
		if err != nil {
			return nil, err
		}
		return nil, errTelegramMiniAppProof
	}
	return fields, nil
}

func (s *sqliteStore) telegramMiniAppReplayAvailable(ctx context.Context) bool {
	var found int
	err := s.db.QueryRowContext(ctx, `SELECT 1 FROM sqlite_master WHERE type='table' AND name='telegram_miniapp_replay'`).Scan(&found)
	return err == nil && found == 1
}

func (s *sqliteStore) consumeTelegramMiniAppProof(ctx context.Context, proof telegramMiniAppProof, now time.Time) (bool, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	if _, err = tx.ExecContext(ctx, `DELETE FROM telegram_miniapp_replay WHERE expires_at<=?`, now.Unix()); err != nil {
		return false, err
	}
	// A proof may have expired while waiting for the write lock.
	if proof.expiresAt <= time.Now().UTC().Unix() {
		return false, errTelegramMiniAppProof
	}
	result, err := tx.ExecContext(ctx, `INSERT INTO telegram_miniapp_replay (proof,expires_at) VALUES (?,?) ON CONFLICT(proof) DO NOTHING`, proof.digest, proof.expiresAt)
	if err != nil {
		return false, err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return false, err
	}
	if err = tx.Commit(); err != nil {
		return false, err
	}
	return count == 1, nil
}

func telegramMiniAppLoopbackHost(host string) bool {
	h, _, err := net.SplitHostPort(host)
	if err != nil {
		h = host
	}
	h = strings.Trim(h, "[]")
	if strings.EqualFold(h, "localhost") {
		return true
	}
	ip := net.ParseIP(h)
	return ip != nil && ip.IsLoopback()
}

func (api *webAPI) telegramMiniAppTrustedOrigin(scheme, host string) bool {
	if host == "" || !(scheme == "https" && api.cfg.WebCookieSecure ||
		scheme == "http" && !api.cfg.WebCookieSecure && telegramMiniAppLoopbackHost(host)) {
		return false
	}
	matches := func(raw string, canonicalApp bool) bool {
		configured, err := url.Parse(raw)
		if err != nil || configured.Host == "" || configured.User != nil || configured.Opaque != "" {
			return false
		}
		if !canonicalApp && (configured.Path != "" || configured.RawQuery != "" || configured.ForceQuery || configured.Fragment != "") {
			return false
		}
		return configured.Scheme == scheme && strings.EqualFold(configured.Host, host)
	}
	if matches(api.cfg.WebAppURL, true) {
		return true
	}
	// Deliberately do not reuse originAllowed: it accepts Host and wildcard CORS.
	for configured := range api.allowedOrigins {
		if matches(configured, false) {
			return true
		}
	}
	return false
}

func (api *webAPI) telegramMiniAppTrustedHost(host string) bool {
	return api.telegramMiniAppTrustedOrigin("https", host) || api.telegramMiniAppTrustedOrigin("http", host)
}

func (api *webAPI) telegramMiniAppSameOrigin(r *http.Request) bool {
	origins := r.Header.Values("Origin")
	if len(origins) != 1 || origins[0] == "" {
		return false
	}
	origin, err := url.Parse(origins[0])
	if err != nil || origin.Opaque != "" || origin.User != nil || origin.Path != "" ||
		origin.RawQuery != "" || origin.ForceQuery || origin.Fragment != "" || !strings.EqualFold(origin.Host, r.Host) {
		return false
	}
	if site := r.Header.Get("Sec-Fetch-Site"); site != "" && site != "same-origin" {
		return false
	}
	// Match the real request Host, not a caller-supplied forwarded host.
	return api.telegramMiniAppTrustedOrigin(origin.Scheme, origin.Host)
}

func (api *webAPI) handleAuthTelegramMiniApp(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodGet && r.Method != http.MethodPost {
		w.Header().Set("Allow", "GET, POST")
		writeAPIError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var store *sqliteStore
	if api.bot != nil {
		store, _ = api.bot.store.(*sqliteStore)
	}
	available := api.cfg.TelegramMiniAppEnabled && strings.TrimSpace(api.cfg.TelegramBotToken) != "" && store != nil && api.telegramMiniAppTrustedHost(r.Host) && store.telegramMiniAppReplayAvailable(r.Context())
	if r.Method == http.MethodGet {
		writeJSON(w, http.StatusOK, map[string]bool{"enabled": available})
		return
	}
	if !api.telegramMiniAppSameOrigin(r) {
		writeAPIError(w, http.StatusForbidden, "origin not allowed")
		return
	}
	if !available {
		writeAPIErrorCode(w, http.StatusServiceUnavailable, "telegram_miniapp_unavailable", "Telegram Mini App sign-in unavailable. Use regular sign-in.")
		return
	}
	if len(r.CookiesNamed(webSessionCookieName)) > 1 {
		writeAPIErrorCode(w, http.StatusConflict, "telegram_miniapp_session_conflict", "Current session cannot be switched automatically. Use regular sign-in.")
		return
	}
	media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || media != "application/json" {
		writeAPIError(w, http.StatusUnsupportedMediaType, "application/json required")
		return
	}
	if !api.allowRate(r, "auth-telegram-miniapp", 20, 10*time.Minute) {
		writeAPIError(w, http.StatusTooManyRequests, "Too many requests. Try regular sign-in.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, telegramMiniAppMaxBody)
	defer r.Body.Close()
	fields, err := readTelegramMiniAppJSONFields(r.Body)
	if err != nil {
		var capErr *http.MaxBytesError
		if errors.As(err, &capErr) {
			writeAPIError(w, http.StatusRequestEntityTooLarge, "request too large")
			return
		}
		writeAPIError(w, http.StatusBadRequest, "bad JSON request")
		return
	}
	var raw string
	if len(fields) != 1 || json.Unmarshal(fields["init_data"], &raw) != nil || raw == "" {
		writeAPIError(w, http.StatusBadRequest, "Telegram launch data required")
		return
	}
	if len(raw) > telegramMiniAppMaxInitData {
		writeAPIError(w, http.StatusRequestEntityTooLarge, "request too large")
		return
	}
	now := time.Now().UTC()
	proof, err := validateTelegramMiniAppProof(raw, api.cfg.TelegramBotToken, now)
	if err != nil {
		writeAPIErrorCode(w, http.StatusUnauthorized, "telegram_miniapp_invalid", "Telegram launch invalid or expired. Reopen the app or use regular sign-in.")
		return
	}
	id := proof.userID
	if api.isOwner(id) {
		// Operator access must use the existing explicitly approved login methods.
		writeAPIErrorCode(w, http.StatusForbidden, "telegram_miniapp_regular_signin", "Use regular sign-in.")
		return
	}
	current, authenticated := api.sessionUserID(r)
	_, cookieErr := r.Cookie(webSessionCookieName)
	if authenticated && current != id || cookieErr == nil && !authenticated {
		writeAPIErrorCode(w, http.StatusConflict, "telegram_miniapp_session_conflict", "Current session cannot be switched automatically. Use regular sign-in.")
		return
	}
	if !authenticated {
		// withCORS already holds the account read lock for a valid existing session.
		// Anonymous requests must also exclude concurrent deletion of the target.
		lock := &api.accountRequests[uint64(id)%uint64(len(api.accountRequests))]
		lock.RLock()
		defer lock.RUnlock()
	}
	account, found, err := store.getWebAccountByUserID(id)
	if err == nil && !found {
		err = sql.ErrNoRows
	}
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			writeAPIErrorCode(w, http.StatusForbidden, "telegram_miniapp_regular_signin", "Use regular sign-in to establish your account.")
		} else {
			writeAPIError(w, http.StatusServiceUnavailable, "Sign-in temporarily unavailable.")
		}
		return
	}
	user, found, err := store.getUser(id)
	if err != nil {
		writeAPIError(w, http.StatusServiceUnavailable, "Sign-in temporarily unavailable.")
		return
	}
	// Never call the generic Telegram linking routine here: it can create or merge
	// accounts and migrate progress. This automatic method only accepts an existing
	// signed positive account paired with its existing user row.
	if !found || account.UserID != id || user.TelegramID != id {
		writeAPIErrorCode(w, http.StatusForbidden, "telegram_miniapp_regular_signin", "Use regular sign-in to establish your account.")
		return
	}
	accepted, err := store.consumeTelegramMiniAppProof(r.Context(), proof, now)
	if errors.Is(err, errTelegramMiniAppProof) {
		writeAPIErrorCode(w, http.StatusUnauthorized, "telegram_miniapp_invalid", "Telegram launch invalid or expired. Reopen the app or use regular sign-in.")
		return
	}
	if err != nil {
		writeAPIError(w, http.StatusServiceUnavailable, "Sign-in temporarily unavailable.")
		return
	}
	if !accepted {
		writeAPIErrorCode(w, http.StatusConflict, "telegram_miniapp_replay", "Telegram launch already used. Reopen the app or use regular sign-in.")
		return
	}
	api.setSessionCookie(w, id)
	if w.Header().Get("Set-Cookie") == "" {
		writeAPIError(w, http.StatusServiceUnavailable, "Sign-in temporarily unavailable. Reopen the app.")
		return
	}
	api.writeSession(w, user)
}

func (s *sqliteStore) pruneTelegramMiniAppReplay(ctx context.Context, now time.Time) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM telegram_miniapp_replay WHERE expires_at<=?`, now.Unix())
	return err
}

// The lifecycle is independent of the public opt-in flag, so expired digests
// are pruned even when the feature is disabled or nobody opens the Mini App.
func runTelegramMiniAppReplayCleanup(ctx context.Context, s store) {
	sqlite, ok := s.(*sqliteStore)
	if !ok {
		return
	}
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	runTelegramMiniAppReplayCleanupLoop(ctx, sqlite, ticker.C, func() time.Time { return time.Now().UTC() })
}

func runTelegramMiniAppReplayCleanupLoop(ctx context.Context, s *sqliteStore, ticks <-chan time.Time, now func() time.Time) {
	cleanup := func(stamp time.Time) {
		pruneCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		if err := s.pruneTelegramMiniAppReplay(pruneCtx, stamp); err != nil && ctx.Err() == nil {
			// Avoid logging proofs or provider/account data.
			log.Printf("unable to prune expired Telegram Mini App proofs")
		}
	}
	cleanup(now())
	for {
		select {
		case <-ctx.Done():
			return
		case stamp, open := <-ticks:
			if !open {
				return
			}
			cleanup(stamp)
		}
	}
}
