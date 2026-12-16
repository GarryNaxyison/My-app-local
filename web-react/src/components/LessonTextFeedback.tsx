import { useId, useLayoutEffect, useRef, useState } from "react";
import { cleanAppText } from "../lib/i18n";
import { canCheckLessonText, type LessonTextRetryAction, type LessonTextRetryResult } from "../lib/lessonTextRetry";
import { Button } from "./ui/button";
import type { TransferEnrollment, TransferEnrollmentResult } from "../lib/lessonTextTransfer";

export type OrdinaryLessonCorrection = { original: string; example: string; explanation: string };

function written(value: unknown): string {
  return typeof value === "string" ? cleanAppText(value).trim() : "";
}

function forComparison(value: string) {
  return value.normalize("NFKC").replace(/[’‘]/gu, "'").replace(/\s+/gu, " ").toLowerCase();
}

// A model answer (including correction_audio_text) alone is not evidence of a mistake.
export function pickOrdinaryLessonCorrection(answer: string, mistakes: unknown): OrdinaryLessonCorrection | null {
  if (!answer.trim() || !Array.isArray(mistakes)) return null;
  const submitted = forComparison(answer);
  const word = "[\\p{L}\\p{N}\\p{M}]";
  for (const item of mistakes) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    const original = written(entry.word);
    const example = written(entry.correction);
    if (!original || !example) continue;
    const candidate = forComparison(original);
    if (candidate === forComparison(example) || !submitted.includes(candidate)) continue;
    const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const before = new RegExp(`^${word}`, "u").test(candidate) ? `(?:^|[^${word.slice(1, -1)}])` : "";
    const after = new RegExp(`${word}$`, "u").test(candidate) ? `(?:$|[^${word.slice(1, -1)}])` : "";
    if (!new RegExp(`${before}${escaped}${after}`, "u").test(submitted)) continue;
    return { original, example, explanation: written(entry.explanation) };
  }
  return null;
}

const labels = {
  ru: {
    answer: "Вы сказали", example: "Попробуйте так", why: "Почему?", details: "Подробный разбор",
    open: "Потренироваться в тексте", close: "Закрыть тренировку", draft: "Тренировочный ответ",
    hint: "Этот черновик не отправляется. Проверки и XP нет.", compare: "Сверить с образцом",
    comparison: "Для самопроверки", yourAttempt: "Ваша попытка",
    check: "Проверить ответ", checking: "Проверяем ответ…", accepted: "Ответ принят",
    notChecked: "Вариант не проверен", offline: "Не удалось проверить ответ. Черновик остался, попробуйте ещё раз.",
    unavailable: "Проверка больше недоступна. Можно сверить черновик с образцом.",
    submitHint: "Ответ отправится только по кнопке «Проверить ответ». XP не начисляются.",
    tooLong: "Для проверки нужно не больше 200 знаков. Сверка с образцом по-прежнему доступна.",
  },
  en: {
    answer: "You said", example: "Try saying this", why: "Why?", details: "Full feedback",
    open: "Practise in writing", close: "Close practice", draft: "Practice answer",
    hint: "This draft is not sent. There is no grading or XP.", compare: "Compare with the example",
    comparison: "Self-check", yourAttempt: "Your attempt",
    check: "Check answer", checking: "Checking your answer…", accepted: "Answer accepted",
    notChecked: "Answer not checked", offline: "Could not check the answer. Your draft is still here; try again.",
    unavailable: "Checking is no longer available. You can still compare your draft with the example.",
    submitHint: "The answer is sent only when you choose ‘Check answer’. There is no XP.",
    tooLong: "Checking accepts up to 200 characters. You can still compare your draft with the example.",
  },
} as const;

const enrollmentCopy = {
  ru: {
    explanation: "Новая ситуация станет доступна через 24 часа, если исходная ошибка ещё в списке. Нет отдельного напоминания.",
    plan: "Запланировать повторение", scheduling: "Планируем…",
    scheduled: "Повторение запланировано. Доступно с", unavailable: "Это повторение уже недоступно.",
    offline: "Не удалось запланировать повторение. Попробуйте ещё раз.",
  },
  en: {
    explanation: "The new situation becomes available after 24 hours if the original mistake is still on your list. There is no separate reminder.",
    plan: "Schedule this practice", scheduling: "Scheduling…",
    scheduled: "Practice scheduled. Available from", unavailable: "This practice is no longer available.",
    offline: "Could not schedule the practice. Try again.",
  },
} as const;

function TextTransferEnrollment({ offer, enroll, locale }: {
  offer: TransferEnrollment;
  enroll: LessonTextRetryAction["enroll"];
  locale: "ru" | "en";
}) {
  const copy = enrollmentCopy[locale];
  const request = useRef<AbortController | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const [result, setResult] = useState<TransferEnrollmentResult | "scheduling" | null>(null);
  useLayoutEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, [offer, enroll]);
  const plan = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setResult("scheduling");
    const reply = await enroll(offer, controller.signal);
    if (request.current !== controller || controller.signal.aborted) return;
    request.current = null;
    setResult(reply.outcome === "discarded" ? null : reply);
  };
  const outcome = result && typeof result !== "string" ? result.outcome : undefined;
  useLayoutEffect(() => {
    if (outcome === "scheduled" || outcome === "unavailable") status.current?.focus();
  }, [outcome]);
  return <div className="lesson-text-feedback__comparison">
    <p>{copy.explanation}</p>
    {outcome !== "scheduled" && outcome !== "unavailable" &&
      <Button type="button" variant="outline" disabled={result === "scheduling"} onClick={() => void plan()}>{copy.plan}</Button>}
    <p ref={status} tabIndex={-1} role="status">
      {result === "scheduling" ? copy.scheduling :
        result?.outcome === "scheduled" ? <>{copy.scheduled} <time dateTime={new Date(result.dueAt).toISOString()}>
          {new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(result.dueAt)}
        </time>.</> :
        outcome === "unavailable" ? copy.unavailable : outcome === "transport_error" ? copy.offline : null}
    </p>
  </div>;
}

export function LessonTextFeedback({ answer, correction, feedback, locale, language, serverRetry }: {
  answer: string;
  correction: OrdinaryLessonCorrection;
  feedback?: string;
  locale: "ru" | "en";
  language?: string;
  serverRetry?: LessonTextRetryAction;
}) {
  const copy = labels[locale];
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [compare, setCompare] = useState(false);
  const [result, setResult] = useState<LessonTextRetryResult | "checking" | null>(null);
  const hadServerRetry = useRef(Boolean(serverRetry));
  const request = useRef<AbortController | null>(null);
  const cancelCheck = () => {
    request.current?.abort();
    request.current = null;
    setResult(null);
  };
  // Tear down in-flight work when the actor, lesson or challenge changes.
  useLayoutEffect(() => {
    if (serverRetry) hadServerRetry.current = true;
    setResult(null);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [serverRetry]);
  const canCheck = canCheckLessonText(draft);
  const check = async () => {
    if (!serverRetry || !canCheck || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setResult("checking");
    const reply = await serverRetry.check(draft, controller.signal);
    if (request.current !== controller || controller.signal.aborted) return;
    request.current = null;
    setResult(reply.outcome === "discarded" ? null : reply);
  };
  const field = useRef<HTMLTextAreaElement>(null);
  const comparison = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (open) field.current?.focus();
  }, [open]);
  useLayoutEffect(() => {
    if (compare) comparison.current?.focus();
  }, [compare]);

  return (
    <div className="lesson-text-feedback">
      <p><strong>{copy.answer}:</strong> <span lang={language} dir="auto">{answer}</span></p>
      <p><strong>{copy.example}:</strong> <span lang={language} dir="auto">{correction.example}</span></p>
      {correction.explanation && <details>
        <summary>{copy.why}</summary>
        <p dir="auto">{correction.explanation}</p>
      </details>}
      <div className="lesson-result-summary__actions">
        <Button type="button" variant="outline" aria-expanded={open} aria-controls={id + "-practice"} onClick={() => {
          setOpen(!open);
          setCompare(false);
          if (open) cancelCheck();
        }}>{open ? copy.close : copy.open}</Button>
      </div>
      <div id={id + "-practice"} hidden={!open}>
        <label htmlFor={id + "-draft"}>{copy.draft}</label>
        {serverRetry && <p>{serverRetry.instruction}</p>}
        <p id={id + "-hint"}>{serverRetry ? copy.submitHint : copy.hint}</p>
        {serverRetry && draft.trim() && !canCheck && <p>{copy.tooLong}</p>}
        <textarea id={id + "-draft"} ref={field} aria-describedby={id + "-hint"} lang={language} dir="auto" rows={3}
          data-unsaved={open && draft.trim() ? "true" : undefined}
          value={draft} onChange={(event) => {
            setDraft(event.target.value);
            setCompare(false);
            cancelCheck();
          }} />
        <div className="lesson-result-summary__actions">
          {serverRetry && <Button type="button" disabled={!canCheck || result === "checking"} onClick={() => void check()}>{copy.check}</Button>}
          <Button type="button" variant="outline" disabled={!draft.trim() || compare} onClick={() => setCompare(true)}>{copy.compare}</Button>
        </div>
        {(serverRetry || hadServerRetry.current) && <div role="status" aria-live="polite">
          {!serverRetry ? copy.unavailable : result === "checking" ? copy.checking :
            result?.outcome === "transport_error" ? copy.offline :
            result?.outcome === "accepted" || result?.outcome === "not_checked" ? (
              <p><strong>{result.outcome === "accepted" ? copy.accepted : copy.notChecked}: </strong>{result.feedback}</p>
            ) : null}
        </div>}
        {open && serverRetry && result && typeof result !== "string" && result.outcome === "accepted" && result.enrollment &&
        <TextTransferEnrollment offer={result.enrollment} enroll={serverRetry.enroll} locale={locale} />}
      {compare && <div className="lesson-text-feedback__comparison">
          <h3 ref={comparison} tabIndex={-1}>{copy.comparison}</h3>
          <p><strong>{copy.yourAttempt}:</strong> <span lang={language} dir="auto">{draft.trim()}</span></p>
          <p><strong>{copy.example}:</strong> <span lang={language} dir="auto">{correction.example}</span></p>
        </div>}
      </div>
      {feedback && <details>
        <summary>{copy.details}</summary>
        <div className="lesson-text-feedback__detail" dir="auto">{feedback}</div>
      </details>}
    </div>
  );
}
