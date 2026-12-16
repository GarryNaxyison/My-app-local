import { useId, useLayoutEffect, useRef, useState } from "react";
import { cleanAppText } from "../lib/i18n";
import { Button } from "./ui/button";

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
  },
  en: {
    answer: "You said", example: "Try saying this", why: "Why?", details: "Full feedback",
    open: "Practise in writing", close: "Close practice", draft: "Practice answer",
    hint: "This draft is not sent. There is no grading or XP.", compare: "Compare with the example",
    comparison: "Self-check", yourAttempt: "Your attempt",
  },
} as const;

export function LessonTextFeedback({ answer, correction, feedback, locale, language }: {
  answer: string;
  correction: OrdinaryLessonCorrection;
  feedback?: string;
  locale: "ru" | "en";
  language?: string;
}) {
  const copy = labels[locale];
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [compare, setCompare] = useState(false);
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
        }}>{open ? copy.close : copy.open}</Button>
      </div>
      <div id={id + "-practice"} hidden={!open}>
        <label htmlFor={id + "-draft"}>{copy.draft}</label>
        <p id={id + "-hint"}>{copy.hint}</p>
        <textarea id={id + "-draft"} ref={field} aria-describedby={id + "-hint"} lang={language} dir="auto" rows={3}
          data-unsaved={open && draft.trim() ? "true" : undefined}
          value={draft} onChange={(event) => {
            setDraft(event.target.value);
            setCompare(false);
          }} />
        <div className="lesson-result-summary__actions">
          <Button type="button" variant="outline" disabled={!draft.trim() || compare} onClick={() => setCompare(true)}>{copy.compare}</Button>
        </div>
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
