import { useRef, useState } from "react";

const steps = [
  ["I’d ___ a coffee.", "like", "want", "I’d like — вежливая просьба.", "I’d like is a polite request."],
  ["With milk, ___.", "please", "welcome", "Please добавляет просьбе вежливости.", "Use please when asking for something."],
  ["Can I get it ___?", "to go", "to walk", "To go означает «с собой».", "To go means you take the drink away."],
] as const;

export default function TrialLesson({ ru }: { ru: boolean }) {
  const modal = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const [choice, setChoice] = useState("");
  const [score, setScore] = useState(0);
  const row = steps[step];
  const button = "min-h-11 rounded-xl px-4 py-2 font-medium border border-current";
  return <>
    <button type="button" className="min-h-12 w-full font-medium underline underline-offset-4"
      onClick={() => { setStep(0); setScore(0); setChoice(""); modal.current?.showModal(); }}>
      {ru ? "Попробовать урок без входа" : "Try a lesson without signing in"}
    </button>
    <dialog ref={modal} aria-labelledby="trial-title"
      className="m-auto w-[min(92vw,430px)] rounded-3xl bg-[color:var(--bg)] p-6 text-[color:var(--text)] backdrop:bg-black/60">
      <h2 id="trial-title" className="text-xl font-bold">{ru ? "В кафе" : "At the café"}</h2>
      <div aria-live="polite" className="my-5">
        {row ? <>
          <small>{step + 1} / {steps.length}</small>
          <div className="my-4 text-xl">{row[0].replace("___", choice ? row[1] : "___")}</div>
          {!choice ? <div className="flex gap-3">
            {(step === 1 ? [row[2], row[1]] : [row[1], row[2]]).map(word => (
              <button type="button" className={button} key={word} onClick={() => {
                setChoice(word);
                if (word === row[1]) setScore(score + 1);
              }}>{word}</button>
            ))}
          </div> : <>
            <strong>{choice === row[1] ? (ru ? "Верно!" : "Correct!") : (ru ? "Правильный ответ — " : "Correct answer — ") + row[1]}</strong>
            <div className="my-3">{row[ru ? 3 : 4]}</div>
            <button type="button" className={button} onClick={() => { setChoice(""); setStep(step + 1); }}>{ru ? "Дальше" : "Next"}</button>
          </>}
        </> : <>
          <strong>{ru ? "Верных ответов" : "Correct answers"} · {score} / {steps.length}</strong>
          <div className="my-3">I’d like a coffee. With milk, please. Can I get it to go?</div>
          <small>{ru ? "Пробный урок не сохраняется." : "Trial progress is not saved."}</small>
        </>}
      </div>
      <button type="button" className="min-h-11 underline" onClick={() => modal.current?.close()}>{ru ? "Закрыть" : "Close"}</button>
    </dialog>
  </>;
}
