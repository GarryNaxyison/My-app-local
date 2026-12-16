import { useEffect, useLayoutEffect, useState } from "react";
import { Repeat2 } from "lucide-react";
import { api } from "../lib/api";
import { normalizeAppLocale } from "../lib/i18n";
import { Button } from "./ui/button";
import { TodayTextTransfer, type TransferGuard } from "./TodayTextTransfer";
import { lessonTextTransferReviewsPath, readTransferAction, type TransferAction } from "../lib/lessonTextTransfer";

type ScopedTransfer = { value: TransferAction; originId: string; requestedId?: string; isCurrent: () => boolean };

type ReviewItem = {
  id: string;
  source: string;
  lesson_id: string;
  title: string;
  due_at: string;
  status: "due" | "upcoming";
  text_transfer?: unknown;
};

type Props = {
  requestedId?: string;
  compact?: boolean;
  interfaceLanguage?: string;
  canStart: boolean;
  hasActiveLesson: boolean;
  busy: boolean;
  start: (lessonId: string) => Promise<boolean>;
  startMistakePractice: (reviewId: string) => Promise<void>;
  transferGuard?: TransferGuard;
  onDue?: (reviewId: string) => void;
};

export function TodayReview({ requestedId, compact = false, interfaceLanguage, canStart, hasActiveLesson, busy, start, startMistakePractice, transferGuard, onDue }: Props) {
  const [item, setItem] = useState<ReviewItem | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [action, setAction] = useState<ScopedTransfer>();
  const [completedId, setCompletedId] = useState<string>();
  useLayoutEffect(() => {
    setAction(undefined);
    setCompletedId(undefined);
  }, [requestedId, transferGuard]);
  useLayoutEffect(() => {
    if (action && !action.isCurrent()) setAction(undefined);
  }, [action, busy, hasActiveLesson]);
  useEffect(() => {
    const controller = new AbortController();
    const current = transferGuard?.();
    const path = current ? lessonTextTransferReviewsPath : "/api/learning-reviews";
    void api<{ items: ReviewItem[] }>(path, { signal: controller.signal, cache: "no-store" }).then((response) => {
      if (controller.signal.aborted || (current && !current())) return;
      const next = response.items.find((entry) =>
        (!requestedId || entry.id === requestedId) &&
        (entry.source === "ai_tutor" && entry.lesson_id || entry.source === "mistake" && entry.id) && Number.isFinite(Date.parse(entry.due_at)),
      );
      const value = current && next?.source === "mistake" && next.status === "due" ? readTransferAction(next.id, next.text_transfer) : undefined;
      // A freshly invoked guard would rebind this old proof to a new lesson/auth generation.
      setAction(value && current && next ? { value, originId: next.id, requestedId, isCurrent: current } : undefined);
      setItem(next ? { id: next.id, source: next.source, lesson_id: next.lesson_id, title: next.title, due_at: next.due_at, status: next.status } : null);
      setCompletedId(undefined);
      if (!compact && next?.status === "due") onDue?.(next.id);
      setLoaded(true);
    }).catch(() => {
      if (!controller.signal.aborted && (!current || current())) {
        setAction(undefined);
        setItem(null);
      }
    });
    return () => controller.abort();
  }, [requestedId, compact, transferGuard, onDue]);

  const locale = normalizeAppLocale(interfaceLanguage);
  const russian = locale === "ru";
  if (!item) return loaded && requestedId
    ? <section className="v2-panel today-review" role="status">{russian ? "Повторение недоступно" : "Review unavailable"}</section>
    : null;
  const due = item.status === "due";
  const mistake = item.source === "mistake";
  const completed = completedId === item.id;
  const formattedDate = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.due_at));
  const Heading = compact ? "h3" : "h2";

  return (
    <section className={compact ? "today-review today-review--compact" : "v2-panel today-review"}>
      <Repeat2 size={22} aria-hidden="true" />
      <div className="today-review__details">
        <Heading>{completed ? russian ? "Повторение завершено" : "Review complete" :
          due ? russian ? "Пора повторить" : "Review due" : russian ? "Ближайшее повторение" : "Next review"}</Heading>
        <p dir="auto">{item.title}</p>
        {!mistake && <time dateTime={item.due_at}>{formattedDate}</time>}
        {due && hasActiveLesson && <p>{russian ? "Сначала завершите текущий урок." : "Finish the current lesson first."}</p>}
      </div>
      {!completed && due && (mistake || canStart) && (
        <Button type="button" variant="outline" disabled={hasActiveLesson || busy} onClick={() => void (mistake ? startMistakePractice(item.id) : start(item.lesson_id))}>
          {mistake ? (russian ? "Исправить ошибку" : "Fix the mistake") : (russian ? "Повторить урок" : "Review lesson")}
        </Button>
      )}
      {action && action.originId === item.id && action.requestedId === requestedId && !hasActiveLesson && !busy &&
        <TodayTextTransfer key={action.value.challenge} originId={action.originId} action={action.value}
          isCurrent={action.isCurrent} russian={russian} onAccepted={() => setCompletedId(item.id)} />}
    </section>
  );
}
