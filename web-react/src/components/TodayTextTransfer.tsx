import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { canCheckLessonText } from "../lib/lessonTextRetry";
import { checkLessonTextTransfer, type TransferAction, type TransferCheckResult } from "../lib/lessonTextTransfer";
import { Button } from "./ui/button";

export type TransferGuard = () => () => boolean;

const copyByLocale = {
  ru: {
    open: "Попробовать в новой ситуации", close: "Закрыть новую ситуацию", answer: "Ответ в новой ситуации",
    submit: "Проверить новый ответ", checking: "Проверяем…", accepted: "Ответ принят. XP не начисляются.",
    hint: "Ответ отправится только при проверке. XP не начисляются.", limit: "Не больше 200 знаков.",
    notChecked: "Вариант не проверен", offline: "Не удалось проверить ответ. Черновик остался, попробуйте ещё раз.",
    unavailable: "Новая ситуация недоступна. Доступно обычное повторение ошибки, если она ещё в списке.",
  },
  en: {
    open: "Try in a new situation", close: "Close the new situation", answer: "Answer in the new situation",
    submit: "Check new answer", checking: "Checking…", accepted: "Answer accepted. No XP is awarded.",
    hint: "Your answer is only sent when you check it. There is no XP.", limit: "Up to 200 characters.",
    notChecked: "Answer not checked", offline: "Could not check your answer. Your draft is still here; try again.",
    unavailable: "The new situation is unavailable. You can still review the original mistake if it is on your list.",
  },
} as const;

export function TodayTextTransfer({ originId, action, isCurrent, russian, onAccepted }: {
  originId: string;
  action: TransferAction;
  isCurrent: () => boolean;
  russian: boolean;
  onAccepted: () => void;
}) {
  const copy = russian ? copyByLocale.ru : copyByLocale.en;
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [result, setResult] = useState<TransferCheckResult | "checking" | null>(null);
  const accepted = result && typeof result !== "string" && result.outcome === "accepted" ? result : null;
  const unavailable = Boolean(result && typeof result !== "string" && result.outcome === "unavailable");
  useLayoutEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    if (open && !accepted && !unavailable) field.current?.focus();
    if (accepted || (open && unavailable)) status.current?.focus();
  }, [open, accepted, unavailable]);
  useEffect(() => {
    if (accepted || unavailable) return;
    const timer = window.setTimeout(() => {
      if (!isCurrent()) return;
      request.current?.abort();
      request.current = null;
      setDraft("");
      setResult({ outcome: "unavailable" });
    }, Math.max(0, action.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [accepted, unavailable, action.expiresAt, isCurrent]);
  const toggle = () => {
    if (!open) {
      if (isCurrent()) setOpen(true);
      return;
    }
    request.current?.abort();
    request.current = null;
    setOpen(false);
    setDraft("");
    setResult(null);
    opener.current?.focus();
  };
  const check = async () => {
    if (!isCurrent() || request.current || !canCheckLessonText(draft)) return;
    const controller = new AbortController();
    request.current = controller;
    setResult("checking");
    const reply = await checkLessonTextTransfer(originId, action, draft, controller.signal);
    if (request.current !== controller || controller.signal.aborted || !isCurrent()) return;
    request.current = null;
    const checked = Date.now() < action.expiresAt ? reply : { outcome: "unavailable" } as const;
    if (checked.outcome === "accepted" || checked.outcome === "unavailable") setDraft("");
    setResult(checked.outcome === "discarded" ? null : checked);
    if (checked.outcome === "accepted") onAccepted();
  };
  return <>
    {!accepted && !unavailable && <Button ref={opener} type="button" variant="outline" aria-expanded={open} aria-controls={id}
      onClick={toggle}>{open ? copy.close : copy.open}</Button>}
    <div id={id} className="today-review__transfer lesson-text-feedback" hidden={!open}>
      {open && !accepted && !unavailable && <>
        <p>{action.instruction}</p>
        <label htmlFor={id + "-answer"}>{copy.answer}</label>
        <p id={id + "-hint"}>{copy.hint} {copy.limit}</p>
        <textarea ref={field} id={id + "-answer"} lang="en" dir="auto" rows={3} value={draft}
          readOnly={result === "checking"} aria-describedby={id + "-hint"}
          onChange={(event) => { setDraft(event.target.value); setResult(null); }} />
        <Button type="button" disabled={result === "checking" || !canCheckLessonText(draft)} onClick={() => void check()}>{copy.submit}</Button>
      </>}
      <div ref={status} tabIndex={-1} role="status">
        {accepted ? <p><strong>{copy.accepted}</strong> {accepted.feedback}</p> :
          unavailable && open ? <p>{copy.unavailable}</p> :
          result === "checking" ? <p>{copy.checking}</p> :
          result?.outcome === "not_checked" ? <p><strong>{copy.notChecked}:</strong> {result.feedback}</p> :
          result?.outcome === "transport_error" ? <p>{copy.offline}</p> : null}
      </div>
    </div>
  </>;
}
