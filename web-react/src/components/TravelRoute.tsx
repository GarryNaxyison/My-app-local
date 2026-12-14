import { useRef, useState } from "react";
import { recordLearningEvent } from "../lib/learningEvents";
import { Button } from "./ui/button";
import { WordCardPrint } from "./WordCardPrint";

const cards = [
  { id: "reservation", word: "reservation", translation: "бронирование", example: "I have a reservation." },
  { id: "ticket", word: "ticket", translation: "билет", example: "I need a ticket." },
  { id: "menu", word: "menu", translation: "меню", example: "Could I see the menu?" },
];

const lessons = [
  { ru: "На стойке отеля", en: "At the hotel", prompt: "I have a ___.", choices: ["reservation", "menu", "platform"] },
  { ru: "На вокзале", en: "At the station", prompt: "I need a ___ for the next train.", choices: ["menu", "ticket", "room"] },
  { ru: "В ресторане", en: "At the restaurant", prompt: "Could I see the ___ before I order?", choices: ["platform", "reservation", "menu"] },
] as const;

const stops = [
  { name: "Отель", en: "Hotel", goal: "Скажите на стойке, что номер уже забронирован.", goalEn: "Tell reception you already booked a room." },
  { name: "Вокзал", en: "Station", goal: "Попросите билет на ближайший поезд.", goalEn: "Ask for a ticket on the next train." },
  { name: "Ресторан", en: "Restaurant", goal: "Попросите меню, чтобы выбрать блюдо.", goalEn: "Ask to see the menu before ordering." },
];

const meanings: Record<string, string> = {
  menu: "меню", platform: "платформа", room: "номер", reservation: "бронирование",
};

function TravelWordReview({ russian, onReview }: { russian: boolean; onReview: () => void }) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const card = cards[index];
  return (
    <details className="travel-word-review">
      <summary>{russian ? "Повторить слова" : "Review words"}</summary>
      <p>{card.translation} · {index + 1}/{cards.length}</p>
      {revealed ? (
        <>
          <p lang="en"><strong>{card.word}</strong></p>
          <p lang="en">{card.example}</p>
          <Button type="button" variant="outline" onClick={() => {
            setIndex((current) => (current + 1) % cards.length);
            setRevealed(false);
          }}>{russian ? "Следующее слово" : "Next word"}</Button>
        </>
      ) : <Button type="button" variant="outline" onClick={() => { onReview(); setRevealed(true); }}>{russian ? "Показать ответ" : "Show answer"}</Button>}
    </details>
  );
}

export function TravelRoute({ russian, owner, onRoleplay }: { russian: boolean; owner: string; onRoleplay: () => void }) {
  const storageKey = `neriva-travel-route-v1:${owner}`;
  const [step, setStep] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey));
      return Number.isInteger(saved) && saved >= 0 && saved <= lessons.length ? saved : 0;
    } catch {
      return 0;
    }
  });
  const attemptKey = storageKey + ":attempt";
  const attempt = useRef<string>("");
  const tracked = useRef(new Set<string>());
  function track(stage: "travel_started" | "travel_completed" | "travel_scene" | "travel_review") {
    if (!globalThis.crypto?.randomUUID || tracked.current.has(stage)) return;
    if (!attempt.current) {
      try { attempt.current = localStorage.getItem(attemptKey) || ""; } catch { /* Session only. */ }
    }
    if (stage === "travel_started") {
      if (attempt.current) return;
      attempt.current = crypto.randomUUID();
      try { localStorage.setItem(attemptKey, attempt.current); } catch { /* Session only. */ }
    }
    if (!attempt.current) return;
    tracked.current.add(stage);
    recordLearningEvent(stage, "", 0, attempt.current);
  }
  function repeat() {
    saveStep(0);
    tracked.current.clear();
    attempt.current = "";
    try { localStorage.removeItem(attemptKey); } catch { /* Session only. */ }
    track("travel_started");
  }
  const [wrong, setWrong] = useState("");
  const lesson = lessons[step];
  function saveStep(next: number) {
    setStep(next);
    try {
      localStorage.setItem(storageKey, String(next));
    } catch {
      // The current session can continue when browser storage is unavailable.
    }
  }
  return (
    <details className="v2-panel travel-route" onToggle={event => {
      if (event.currentTarget.open && step === 0) track("travel_started");
    }}>
      <summary>{russian ? "Маршрут «Поездка»" : "Travel practice route"}</summary>
      <p>{russian ? "Три коротких задания на английском" : "Three short exercises in English"} · {step}/{lessons.length}</p>
      <ol className="travel-stops" aria-label={russian ? "Этапы поездки" : "Travel steps"}>
        {stops.map((stop, i) => <li key={stop.en} aria-current={step === i ? "step" : undefined} data-done={i < step}>
          <span>{i < step ? "✓" : i + 1}</span>{russian ? stop.name : stop.en}
        </li>)}
      </ol>
      {lesson ? (
        <>
          <h3>{russian ? lesson.ru : lesson.en}</h3>
          <p>{russian ? stops[step].goal : stops[step].goalEn}</p>
          <p className="travel-sentence" lang="en">{lesson.prompt}</p>
          <div className="home-insights-v2__actions">
            {lesson.choices.map((choice) => (
              <Button key={choice} lang="en" type="button" variant="outline" onClick={() => {
                if (step === 0) track("travel_started");
                if (choice !== cards[step].word) {
                  setWrong(choice);
                  return;
                }
                setWrong("");
                if (step + 1 === lessons.length) track("travel_completed");
                saveStep(step + 1);
              }}>{choice}</Button>
            ))}
          </div>
          {wrong && <p className="travel-hint" role="status">{russian
            ? `${wrong[0].toUpperCase() + wrong.slice(1)} — «${meanings[wrong]}». Здесь нужно слово «${cards[step].translation}». Попробуйте ещё раз.`
            : "Try again. " + stops[step].goalEn}</p>}
        </>
      ) : (
        <>
          <p role="status">{russian ? "Все задания выполнены. Повторите фразы или попробуйте сцену «Ресторан»." : "All exercises complete. Review the phrases or try the Restaurant scene."}</p>
          <div className="home-insights-v2__actions">
          <Button type="button" onClick={() => { track("travel_scene"); onRoleplay(); }}>{russian ? "Начать сцену «Ресторан»" : "Start the Restaurant scene"}</Button>
          <Button type="button" variant="outline" onClick={repeat}>{russian ? "Повторить маршрут" : "Repeat the route"}</Button>
          </div>
          <TravelWordReview russian={russian} onReview={() => track("travel_review")} />
          <WordCardPrint items={cards} russian={russian} />
        </>
      )}
    </details>
  );
}
