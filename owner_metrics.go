package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"log"
	"strings"
	"time"
)

// Count confirmed receipts independently of referral eligibility. No buyer IDs
// or clear-text provider references are needed by the report.
func recordOwnerPayment(storage store, currency, chargeID string, amount int64) {
	s, ok := storage.(*sqliteStore)
	chargeID = strings.TrimSpace(chargeID)
	if !ok || chargeID == "" || amount <= 0 || (currency != "RUB" && currency != "XTR") {
		return
	}
	receipt := sha256.Sum256([]byte(currency + ":" + chargeID))
	_, err := s.db.Exec(`INSERT INTO owner_payments(receipt,day,currency,amount)
 VALUES(?,?,?,?) ON CONFLICT(receipt) DO NOTHING`, receipt[:], time.Now().UTC().Format(time.DateOnly), currency, amount)
	if err != nil {
		log.Print("owner metrics: receipt not recorded")
	}
}

type routerUsage struct {
	Seconds float64         `json:"seconds"`
	Cost    json.RawMessage `json:"cost"`
}

type voiceAccountKey struct{}

func voiceUsageContext(ctx context.Context, id int64) context.Context {
	return context.WithValue(ctx, voiceAccountKey{}, id)
}

func (c *openRouterClient) recordUsage(ctx context.Context, usage *routerUsage) {
	if c.metrics == nil {
		return
	}
	var cost *float64
	var credits float64
	priced := 0
	if usage != nil && json.Unmarshal(usage.Cost, &cost) == nil && cost != nil && *cost >= 0 {
		credits = *cost
		priced = 1
	}
	if id, ok := ctx.Value(voiceAccountKey{}).(int64); ok {
		c.metrics.recordTransferOutcome(id, time.Now().UTC(), transferDelta{Calls: 1, Priced: priced, Credits: credits})
	}
	_, err := c.metrics.db.Exec(`INSERT INTO owner_ai_daily(day,calls,priced,credits)
 VALUES(?,1,?,?) ON CONFLICT(day) DO UPDATE SET
 calls=calls+1, priced=priced+excluded.priced, credits=credits+excluded.credits`,
		time.Now().UTC().Format(time.DateOnly), priced, credits)
	if err != nil {
		log.Print("owner metrics: AI usage not recorded")
	}
}
