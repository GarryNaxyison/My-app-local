import { useId, useRef, useState } from "react";
import { Button } from "./ui/button";
import { api } from "../lib/api";
import type { VocabularyItem } from "../lib/types";
import { TextCards, readTextCards } from "./TextCards";
import "./text-practice.css";

const maxLength = 1200;

export function TextPractice({ russian, cardKey }: { russian: boolean; cardKey: string }) {
  const id = useId();
  const [scenario, setScenario] = useState("");
  const [source, setSource] = useState("");
  const [material, setMaterial] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [generated, setGenerated] = useState<string[]>([]);
  const [words, setWords] = useState<VocabularyItem[]>(() => readTextCards(cardKey));
  const [exportVersion, setExportVersion] = useState(0);
  const [usingFallback, setUsingFallback] = useState(false);
  const pending = useRef(false);
  const length = Array.from(source).length;
  function selectTask(task: string) {
    if (task === question) return;
    setQuestion(task);
    setAnswer("");
    setFeedback("");
  }
  const questions = russian
    ? ["Сформулируйте главную мысль в одном предложении.", "Выберите важную деталь и объясните, почему она важна."]
    : ["Summarise the main idea in one sentence.", "Choose a key detail and explain why it matters."];
  return (
    <details className="v2-panel text-practice">
      <summary>{russian ? "Практика из своего текста" : "Practise with your own text"}</summary>
      <form onSubmit={async (event) => {
        event.preventDefault();
        const text = source.trim();
        if (!text || length > maxLength || pending.current) return;
        pending.current = true;
        setBusy(true);
        setQuestion("");
        setAnswer("");
        setFeedback("");
        setUsingFallback(false);
        setScenario("");
        setWords([]);
        try {
          const result = await api<{ scenario?: string; questions: string[]; words?: { word: string; translation: string }[] }>("/api/practice/text-questions", { method: "POST", body: { text } });
          if (!Array.isArray(result.questions) || result.questions.length !== 2 || !result.questions.every((value) => typeof value === "string" && value.trim())) throw new Error("Invalid questions");
          const prompts = result.questions.map(value => value.trim());
          if (prompts[0].toLowerCase() === prompts[1].toLowerCase()) throw new Error("Duplicate questions");
          setGenerated(prompts);
          const task = typeof result.scenario === "string" ? result.scenario.trim() : "";
          if (Array.from(task).length <= 240 && !prompts.includes(task)) setScenario(task);
          if (Array.isArray(result.words)) {
            setWords(result.words.filter((item) => item && typeof item.word === "string" && typeof item.translation === "string" && item.word.trim() && item.translation.trim())
              .slice(0, 6).map((item, index) => ({ word: item.word.trim(), translation: item.translation.trim(), id: `text-word-${index}` })));
          }
        } catch {
          setGenerated(questions);
          setUsingFallback(true);
        } finally {
          setExportVersion((version) => version + 1);
          setMaterial(text);
          pending.current = false;
          setBusy(false);
        }
      }}>
        <label htmlFor={id}>{russian ? "Вставьте короткий текст" : "Paste a short text"}</label>
        <textarea id={id} value={source} aria-describedby={`${id}-length`} onChange={(event) => {
          setSource(event.target.value);
          setMaterial("");
          setQuestion("");
          setAnswer("");
          setFeedback("");
        }} disabled={busy} />
        <p id={`${id}-length`}>{length} / {maxLength}</p>
        <Button type="submit" disabled={busy || !source.trim() || length > maxLength}>
          {russian ? "Подготовить вопросы" : "Prepare questions"}
        </Button>
      </form>
      {usingFallback && material && <p>{russian ? "Вопросы по тексту недоступны. Можно выбрать готовый вопрос." : "Text-specific questions are unavailable. Choose a standard question below."}</p>}
      {material && <h3>{russian ? "Выберите задание" : "Choose a task"}</h3>}
      {material && scenario && <div className="text-scenario">
        <strong>{russian ? "Ситуация" : "Situation"}</strong>
        <Button type="button" variant="outline" disabled={busy} aria-pressed={question === scenario} onClick={() => selectTask(scenario)}>{scenario}</Button>
      </div>}
      {material && <ul>{generated.map((prompt) => <li key={prompt}>
        <Button type="button" variant="outline" disabled={busy} aria-pressed={question === prompt} onClick={() => selectTask(prompt)}>{prompt}</Button>
      </li>)}</ul>}
      {question && <form onSubmit={async (event) => {
        event.preventDefault();
        if (!answer.trim() || pending.current) return;
        pending.current = true;
        setBusy(true);
        setFeedback("");
        try {
          const response = await api<{ reply?: string }>("/api/practice", {
            method: "POST",
            body: { text: `Review the learner's answer in the context of this reading exercise.\n${JSON.stringify({ material, question, answer: answer.trim() })}` },
          });
          const reply = response.reply?.trim();
          if (!reply) throw new Error("empty practice response");
          setFeedback(reply);
        } catch {
          setFeedback(russian ? "Не удалось проверить ответ. Попробуйте снова." : "Could not check your answer. Try again.");
        } finally {
          pending.current = false;
          setBusy(false);
        }
      }}>
        <p>{question}</p>
        <label htmlFor={`${id}-answer`}>{russian ? "Ваш ответ" : "Your answer"}</label>
        <textarea id={`${id}-answer`} value={answer} maxLength={maxLength} onChange={(event) => { setAnswer(event.target.value); setFeedback(""); }} disabled={busy} />
        <Button type="submit" disabled={busy || !answer.trim()}>{russian ? "Проверить ответ" : "Check answer"}</Button>
      </form>}
      {feedback && <p role="status" style={{ whiteSpace: "pre-wrap" }}>{feedback}</p>}
      {(exportVersion > 0 || words.length > 0) && <TextCards key={exportVersion} initial={words} storageKey={cardKey} russian={russian} />}
    </details>
  );
}
