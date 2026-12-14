import { memo, useState } from "react";
import type { VocabularyItem } from "../lib/types";
import { Button } from "./ui/button";
import { WordCardPrint } from "./WordCardPrint";

export function readTextCards(key: string): VocabularyItem[] {
  if (!key) return [];
  try {
    const data = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(data)) return [];
    return data.filter(item => typeof item?.word === "string" && item.word.trim() &&
      typeof item.translation === "string" && item.translation.trim()).slice(0, 6)
      .map(({word, translation}, index) => ({id: String(index), word, translation}));
  } catch {
    return [];
  }
}

type Props = { initial: VocabularyItem[]; storageKey: string; russian: boolean };

export const TextCards = memo(function TextCards({ initial, storageKey, russian }: Props) {
  const [rows, setRows] = useState(() => initial.map(item => ({...item, included: true})));
  const [hasSaved, setHasSaved] = useState(() => readTextCards(storageKey).length > 0);
  const [status, setStatus] = useState<"saved" | "error" | "">("");
  const selected = rows.filter(row => row.included).map(row => ({
    id: row.id, word: row.word.trim(), translation: row.translation?.trim() || "",
  }));
  const invalid = selected.some(row => !row.word || !row.translation);
  const duplicate = new Set(selected.map(row => row.word.toLowerCase())).size !== selected.length;
  const ready = selected.length > 0 && !invalid && !duplicate;

  function update(index: number, patch: Partial<typeof rows[number]>) {
    setRows(current => current.map((row, i) => i === index ? {...row, ...patch} : row));
    setStatus("");
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(selected.map(({word, translation}) => ({word, translation}))));
      setHasSaved(true);
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  }

  return <section className="text-cards">
    <h3>{russian ? "Слова для печати" : "Words to print"} · {selected.length} / 6</h3>
    <p>{russian ? "Отметьте нужные слова и проверьте перевод. В этом браузере сохраняется один набор для пары языков." :
      "Select words and check the translations. This browser keeps one set per language pair."}</p>
    {rows.map((row, i) => <div className="text-card-row" key={row.id}>
      <label>
        <input type="checkbox" checked={row.included} aria-label={(russian ? "Включить карточку " : "Include card ") + (i + 1)}
          onChange={event => update(i, {included: event.target.checked})} />
      </label>
      <input dir="auto" aria-label={(russian ? "Слово " : "Word ") + (i + 1)} placeholder={russian ? "Слово" : "Word"}
        maxLength={80} value={row.word} onChange={event => update(i, {word:event.target.value})} />
      <input dir="auto" aria-label={(russian ? "Перевод " : "Translation ") + (i + 1)} placeholder={russian ? "Перевод" : "Translation"}
        maxLength={180} value={row.translation || ""} onChange={event => update(i, {translation:event.target.value})} />
    </div>)}
    {invalid ? <p role="alert">{russian ? "Заполните слово и перевод." : "Enter both a word and a translation."}</p>
      : duplicate && <p role="alert">{russian ? "Снимите отметку с повторяющегося слова." : "Deselect the duplicate word."}</p>}
    <div className="text-card-actions">
      {rows.length < 6 && <Button variant="outline" type="button" onClick={() => {
        setRows([...rows, {id: "added-" + rows.length, word:"", translation:"", included:true}]);
        setStatus("");
      }}>{russian ? "Добавить слово" : "Add word"}</Button>}
      {storageKey && <Button type="button" disabled={!ready} onClick={save}>
        {hasSaved ? (russian ? "Заменить набор" : "Replace set") : (russian ? "Сохранить набор" : "Save set")}
      </Button>}
      {hasSaved && <Button type="button" variant="ghost" onClick={() => {
        setRows(readTextCards(storageKey).map(item => ({...item, included:true})));
        setStatus("");
      }}>{russian ? "Открыть сохранённый" : "Open saved set"}</Button>}
    </div>
    {status === "saved" && <p role="status">{russian ? "Набор сохранён в этом браузере." : "Set saved in this browser."}</p>}
    {status === "error" && <p role="alert">{russian ? "Не удалось сохранить набор." : "Could not save the set."}</p>}
    {ready && <WordCardPrint items={selected} russian={russian} preselected />}
  </section>;
});
