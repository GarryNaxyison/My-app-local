import { api, ApiError, ordinaryLessonAttemptId } from "./api";
import { lessonTextRetryWithTransferPath, readTransferEnrollment, type TransferEnrollment, type TransferEnrollmentResult } from "./lessonTextTransfer";

export type LessonTextRetryChallenge = {
  id: string;
  attempt: string;
  expiresAt: number;
  instruction: string;
};

export type LessonTextRetryResult =
  | { outcome: "accepted"; feedback: string; enrollment?: TransferEnrollment }
  | { outcome: "not_checked"; feedback: string }
  | { outcome: "unavailable" | "transport_error" | "discarded" };

export type LessonTextRetryAction = {
  instruction: string;
  check: (text: string, signal: AbortSignal) => Promise<LessonTextRetryResult>;
  enroll: (enrollment: TransferEnrollment, signal: AbortSignal) => Promise<TransferEnrollmentResult>;
};

export function readLessonTextRetry(value: unknown, attempt: string, now = Date.now()): LessonTextRetryChallenge | null {
  if (!value || typeof value !== "object" || !ordinaryLessonAttemptId(attempt)) return null;
  const item = value as Record<string, unknown>;
  if (item.source_lesson_attempt_id !== attempt || item.level !== "A2" ||
      typeof item.challenge_id !== "string" || !/^[a-f0-9]{64}$/.test(item.challenge_id) ||
      typeof item.expires_at !== "string" || !item.expires_at.endsWith("Z") ||
      typeof item.instruction !== "string" || !item.instruction.trim() || item.instruction.length > 500) return null;
  const expiresAt = Date.parse(item.expires_at);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return null;
  return { id: item.challenge_id, attempt, expiresAt: Math.min(expiresAt, now + 15 * 60_000), instruction: item.instruction.trim() };
}

export function canCheckLessonText(text: string) {
  const normalized = text.trim();
  return Boolean(normalized) && Array.from(normalized).length <= 200;
}

export async function requestLessonTextRetry(challenge: LessonTextRetryChallenge, text: string, signal: AbortSignal): Promise<LessonTextRetryResult> {
  if (signal.aborted) return { outcome: "discarded" };
  try {
    const result = await api<unknown>(lessonTextRetryWithTransferPath, {
      method: "POST", cache: "no-store", signal,
      body: { challenge_id: challenge.id, source_lesson_attempt_id: challenge.attempt, text: text.trim() },
    });
    if (signal.aborted) return { outcome: "discarded" };
    const reply = result && typeof result === "object" ? result as Record<string, unknown> : {};
    if ((reply.outcome === "accepted" || reply.outcome === "not_checked") &&
        typeof reply.feedback === "string" && reply.feedback.trim() && reply.feedback.length <= 1000) {
      return reply.outcome === "accepted"
        ? { outcome: "accepted", feedback: reply.feedback.trim(), enrollment: readTransferEnrollment(reply.transfer_enrollment) }
        : { outcome: "not_checked", feedback: reply.feedback.trim() };
    }
    return { outcome: "transport_error" };
  } catch (error) {
    if (signal.aborted) return { outcome: "discarded" };
    // Old/mixed deployments may not have this route. Keep local practice usable.
    if (error instanceof ApiError && [401, 404, 405, 409, 410].includes(error.status)) return { outcome: "unavailable" };
    return { outcome: "transport_error" };
  }
}
