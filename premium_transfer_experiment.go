package main

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"log"
	"time"
)

func premiumTransferVariant(enabled, premium bool, accountID int64) string {
	if !enabled || premium || accountID == 0 {
		return ""
	}
	var input [8]byte
	binary.BigEndian.PutUint64(input[:], uint64(accountID))
	digest := sha256.Sum256(input[:])
	if digest[0]&1 == 0 {
		return "control"
	}
	return "offer"
}

func (api *webAPI) recordPremiumTransferEnrollment(ctx context.Context, user userState, now time.Time) {
	variant := premiumTransferVariant(api.cfg.PremiumTransferExperiment, user.isPremium(now), user.TelegramID)
	storage, ok := api.bot.store.(*sqliteStore)
	if !ok || variant == "" {
		return
	}
	_, err := storage.db.ExecContext(ctx, `INSERT INTO learning_events
		(telegram_id, event_id, stage, format, elapsed_ms, created_at)
		VALUES (?, 'premium-transfer-v1', ?, '', 0, ?)
		ON CONFLICT(telegram_id, event_id) DO NOTHING`,
		user.TelegramID, "premium_transfer_"+variant, formatDBTime(now))
	if err != nil {
		log.Printf("Could not record Premium experiment enrollment: %v", err)
	}
}

func recordPremiumTransferPurchase(ctx context.Context, storage store, userID int64, now time.Time) {
	db, ok := storage.(*sqliteStore)
	if !ok {
		return
	}
	_, err := db.db.ExecContext(ctx, `INSERT INTO learning_events
		(telegram_id, event_id, stage, format, elapsed_ms, created_at)
		SELECT ?, 'premium-transfer-purchase-v1', 'premium_transfer_purchased', '', 0, ?
		WHERE EXISTS (SELECT 1 FROM learning_events WHERE telegram_id=? AND event_id='premium-transfer-v1')
		ON CONFLICT(telegram_id, event_id) DO NOTHING`, userID, formatDBTime(now), userID)
	if err != nil {
		log.Printf("Could not record Premium experiment purchase: %v", err)
	}
}

type transferDelta struct {
	Started, Completed, Calls, Priced int
	Credits                           float64
}

// Keep only account-level flags and the known portion of voice costs.
// A completed lesson requires a free start inside the observation window.
func (s *sqliteStore) recordTransferOutcome(id int64, now time.Time, d transferDelta) {
	_, err := s.db.Exec(`INSERT INTO premium_transfer_outcomes
 (telegram_id,free_started,free_completed,voice_calls,voice_priced,voice_credits)
 SELECT telegram_id,?3,0,?5,?6,?7 FROM learning_events
 WHERE telegram_id=?1 AND event_id='premium-transfer-v1'
 AND julianday(?2)>=julianday(created_at) AND julianday(?2)<julianday(created_at)+7
 ON CONFLICT(telegram_id) DO UPDATE SET
 free_started=max(free_started,excluded.free_started),
 free_completed=max(free_completed,free_started * ?4),
 voice_calls=voice_calls+excluded.voice_calls,
 voice_priced=voice_priced+excluded.voice_priced,
 voice_credits=voice_credits+excluded.voice_credits`,
		id, formatDBTime(now), d.Started, d.Completed, d.Calls, d.Priced, d.Credits)
	if err != nil {
		log.Print("Premium experiment outcome not recorded")
	}
}
