package main

import (
	"encoding/hex"
	"html/template"
	"net/http"
	"sync"
	"time"
)

type mobileToken struct {
	token string
	until time.Time
}
type mobileChallengeStore struct {
	sync.Mutex
	entries map[string]mobileToken
}

// Relay a browser widget response once. Only verifyWebCaptcha at login or
// registration authorizes the request. The random ID travels in the fragment.
func (api *webAPI) handleMobileChallenge(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Frame-Options", "DENY")
	if !api.webCaptchaEnabled() {
		writeAPIError(w, 404, "Unavailable")
		return
	}
	if r.Method == http.MethodGet {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_ = mobileChallengePage.Execute(w, api.cfg.WebTurnstileSiteKey)
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, 405, "POST required")
		return
	}
	var req struct {
		ID    string `json:"id"`
		Token string `json:"token"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	if !decodeJSONRequest(w, r, &req) {
		return
	}
	if _, err := hex.DecodeString(req.ID); err != nil || len(req.ID) != 32 || len(req.Token) > 2048 {
		writeAPIError(w, 400, "Invalid challenge")
		return
	}
	result, ok := api.mobileChallenges.exchange(req.ID, req.Token, time.Now())
	if !ok {
		writeAPIError(w, 429, "Busy")
		return
	}
	writeJSON(w, 200, map[string]string{"token": result})
}

func (s *mobileChallengeStore) exchange(id, token string, now time.Time) (string, bool) {
	s.Lock()
	defer s.Unlock()
	for k, v := range s.entries {
		if !v.until.After(now) {
			delete(s.entries, k)
		}
	}
	if token == "" {
		entry := s.entries[id]
		delete(s.entries, id)
		return entry.token, true
	}
	if len(s.entries) >= 512 {
		return "", false
	}
	if s.entries == nil {
		s.entries = make(map[string]mobileToken)
	}
	s.entries[id] = mobileToken{token, now.Add(2 * time.Minute)}
	return "", true
}

var mobileChallengePage = template.Must(template.New("verify").Parse(`<!doctype html>
<html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>NERIVA · Проверка</title>
<style>body{font:18px/1.5 system-ui;margin:12vh auto;padding:12px;max-width:400px;color:#182343;text-align:center}</style>
<h1>NERIVA</h1><p role="status" id="message">Пройдите проверку для входа в приложение.</p>
<script>
const id=location.hash.slice(1);
history.replaceState(null,"",location.pathname);
const msg=document.getElementById("message");
function failed(){msg.textContent="Вернитесь в приложение и повторите проверку."}
async function complete(token){
 try {
 const response=await fetch(location.pathname,{method:"POST",credentials:"omit",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,token})});
 if(!response.ok)throw Error();
 msg.textContent="Готово. Вернитесь в приложение NERIVA.";
 }catch{failed()}
}
</script>
<div class="cf-turnstile" data-sitekey="{{.}}" data-callback="complete" data-error-callback="failed"></div>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer onerror="failed()"></script></html>`))
