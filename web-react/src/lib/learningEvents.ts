import { api } from "./api";

type Stage = "today_opened" | "lesson_started" | "answer_submitted" | "answer_checked" | "retry_submitted" | "review_due" | "transfer_completed" | "premium_transfer_shown" | "premium_transfer_clicked" | "travel_started" | "travel_completed" | "travel_review" | "travel_scene";

export function recordLearningEvent(stage: Stage, format: "" | "text" | "voice" = "", elapsed = 0, attemptId?: string) {
  sendEvent(stage, format, elapsed, attemptId);
}

export function recordScenarioChoice(topic: string) {
  sendEvent("roleplay_selected", topic, 0);
}

function sendEvent(stage: Stage | "roleplay_selected", format: string, elapsed: number, attemptId?: string) {
  if (!globalThis.crypto?.randomUUID) return;
  void api("/api/learning-events", {
    method: "POST",
    keepalive: true,
    body: { id: crypto.randomUUID(), attempt_id: attemptId, stage, format, elapsed_ms: Math.max(0, Math.min(86400000, Math.round(elapsed))) },
  }).catch(() => {});
}
