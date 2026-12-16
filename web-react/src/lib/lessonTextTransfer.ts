import { api, ApiError } from "./api";

const capability = "?cap=lesson-text-transfer-v1";
export const lessonTextRetryWithTransferPath = "/api/lesson/text-retry" + capability;
export const lessonTextTransferReviewsPath = "/api/learning-reviews" + capability;

type Failure = { outcome: "unavailable" | "transport_error" | "discarded" };
export type TransferEnrollment = { originId: string; proof: string; expiresAt: number };
export type TransferAction = { challenge: string; expiresAt: number; instruction: string };
export type TransferEnrollmentResult = { outcome: "scheduled"; dueAt: number } | Failure;
export type TransferCheckResult = { outcome: "accepted" | "not_checked"; feedback: string } | Failure;

function object(value: unknown) {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function utc(value: unknown) {
  return typeof value === "string" && value.endsWith("Z") ? Date.parse(value) : NaN;
}

function liveExpiry(value: unknown, now: number) {
  const expiry = utc(value);
  return expiry > now ? Math.min(expiry, now + 15 * 60_000) : 0;
}

export function readTransferEnrollment(value: unknown, now = Date.now()): TransferEnrollment | undefined {
  const item = object(value);
  const expiresAt = liveExpiry(item.expires_at, now);
  if (!expiresAt || typeof item.origin_review_id !== "string" || !/^mistake:[a-f0-9]{64}$/.test(item.origin_review_id) ||
    typeof item.enrollment_proof !== "string" || !/^[a-f0-9]{32}\.[0-9]{1,12}\.[a-f0-9]{64}$/.test(item.enrollment_proof)) return;
  return { originId: item.origin_review_id, proof: item.enrollment_proof, expiresAt };
}

export function readTransferAction(originId: string, value: unknown, now = Date.now()): TransferAction | undefined {
  const item = object(value);
  const expiresAt = liveExpiry(item.expires_at, now);
  if (!expiresAt || !/^mistake:[a-f0-9]{64}$/.test(originId) || item.level !== "A2" ||
    typeof item.challenge_id !== "string" || !/^[a-f0-9]{64}\.[0-9]{1,12}\.[a-f0-9]{64}$/.test(item.challenge_id) ||
    typeof item.instruction !== "string" || !item.instruction.trim() || item.instruction.length > 500) return;
  return { challenge: item.challenge_id, expiresAt, instruction: item.instruction.trim() };
}

function requestFailure(error: unknown, signal: AbortSignal): Failure {
  if (signal.aborted) return { outcome: "discarded" };
  return { outcome: error instanceof ApiError && [401, 404, 405, 409, 410].includes(error.status) ? "unavailable" : "transport_error" };
}

export async function enrollLessonTextTransfer(offer: TransferEnrollment, signal: AbortSignal): Promise<TransferEnrollmentResult> {
  if (signal.aborted) return { outcome: "discarded" };
  if (Date.now() >= offer.expiresAt) return { outcome: "unavailable" };
  try {
    const reply = object(await api<unknown>("/api/lesson/text-transfer/enroll" + capability, {
      method: "POST", cache: "no-store", signal,
      body: { origin_review_id: offer.originId, enrollment_proof: offer.proof },
    }));
    if (signal.aborted) return { outcome: "discarded" };
    const dueAt = utc(reply.due_at);
    if (reply.status === "scheduled" && Number.isFinite(dueAt)) return { outcome: "scheduled", dueAt };
    return { outcome: "transport_error" };
  } catch (error) {
    return requestFailure(error, signal);
  }
}

export async function checkLessonTextTransfer(originId: string, action: TransferAction, text: string, signal: AbortSignal): Promise<TransferCheckResult> {
  if (signal.aborted) return { outcome: "discarded" };
  if (Date.now() >= action.expiresAt) return { outcome: "unavailable" };
  try {
    const reply = object(await api<unknown>("/api/lesson/text-transfer/check" + capability, {
      method: "POST", cache: "no-store", signal,
      body: { origin_review_id: originId, challenge_id: action.challenge, text: text.trim() },
    }));
    if (signal.aborted) return { outcome: "discarded" };
    if ((reply.outcome === "accepted" || reply.outcome === "not_checked") &&
      typeof reply.feedback === "string" && reply.feedback.trim() && reply.feedback.length <= 1000) {
      return { outcome: reply.outcome, feedback: reply.feedback.trim() };
    }
    return { outcome: "transport_error" };
  } catch (error) {
    return requestFailure(error, signal);
  }
}
