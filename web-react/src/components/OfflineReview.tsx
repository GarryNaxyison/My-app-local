import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { api } from "../lib/api";

type Card = { id: string; title: string; answer?: string };
const ownerKey = "neriva-offline-owner";
type Attempt = { id: string; card: string; remembered: boolean };
const attemptPrefix = (owner: string) => `neriva-offline-attempt:${owner}:`;

function pendingAttempts(owner: string): Attempt[] {
  const prefix = attemptPrefix(owner);
  const attempts: Attempt[] = [];
  for (const key of Object.keys(localStorage).filter(key => key.startsWith(prefix)).sort()) {
    try {
      const item = JSON.parse(localStorage.getItem(key) || "null");
      if (item && typeof item.id === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(item.id) && key === prefix + item.id && typeof item.card === "string" && typeof item.remembered === "boolean") {
        attempts.push(item);
      }
    } catch { /* A damaged entry must not block other attempts. */ }
  }
  return attempts;
}

async function cardDigest(id: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function syncOfflineCards(owner: string, signal: AbortSignal) {
  const reviewedKey = `neriva-offline-reviewed:${owner}`;
  const syncedKey = `neriva-offline-synced:${owner}`;
  try {
    const reviewed: string[] = JSON.parse(localStorage.getItem(reviewedKey) || "[]");
    const synced = new Set<string>(JSON.parse(localStorage.getItem(syncedKey) || "[]"));
    const queue = pendingAttempts(owner);
    for (let offset = 0; offset < queue.length && !signal.aborted; offset += 100) {
      const batch = queue.slice(offset, offset + 100);
      const attempts = await Promise.all(batch.map(async item => ({
        id: item.id, card_id: await cardDigest(item.card), remembered: item.remembered,
      })));
      if (signal.aborted || localStorage.getItem(ownerKey) !== owner) return;
      const reply = await api<{ accepted?: number }>("/api/offline-reviews", {
        method: "POST", body: { owner, attempts }, signal,
      });
      if (reply?.accepted !== batch.length || signal.aborted || localStorage.getItem(ownerKey) !== owner) return;
      for (const item of batch) if (item.remembered) synced.add(item.card);
      localStorage.setItem(syncedKey, JSON.stringify([...synced]));
      for (const item of batch) localStorage.removeItem(attemptPrefix(owner) + item.id);
    }
    // Older clients saved only a set of successful cards.
    const pending = [...new Set(reviewed)].filter((id) => typeof id === "string" && !synced.has(id));
    for (let offset = 0; offset < pending.length && !signal.aborted; offset += 100) {
      const batch = pending.slice(offset, offset + 100);
      const digests = await Promise.all(batch.map(cardDigest));
      if (signal.aborted || localStorage.getItem(ownerKey) !== owner) return;
      await api("/api/offline-reviews", { method: "POST", body: { owner, card_ids: digests }, signal });
      for (const id of batch) synced.add(id);
      localStorage.setItem(syncedKey, JSON.stringify([...synced]));
    }
  } catch {
    // Keep pending local marks for the next authenticated session or reconnect.
  }
}

export function offlineCardIDs(owner: string): string[] | null {
  try {
    const raw = localStorage.getItem(`neriva-offline-cards:${owner}`);
    if (!raw) return null;
    return (JSON.parse(raw) as Card[]).map(card => card.id);
  } catch {
    return null;
  }
}

export function saveOfflineCards(owner: string, cards: Card[]) {
  if (!owner) return false;
  try {
    const key = `neriva-offline-cards:${owner}`;
    const current = localStorage.getItem(ownerKey);
    if (current && current !== owner) return false;
    localStorage.setItem(ownerKey, owner);
    localStorage.setItem(key, JSON.stringify(cards.filter(card => card.answer?.trim()).slice(0, 100)));
    return true;
  } catch {
    return false;
  }
}

export function selectOfflineOwner(owner: string) {
  try {
    if (owner && localStorage.getItem(`neriva-offline-cards:${owner}`)) localStorage.setItem(ownerKey, owner);
    else localStorage.removeItem(ownerKey);
  } catch {
    return;
  }
}

export function clearOfflineOwner() {
  try {
    localStorage.removeItem(ownerKey);
  } catch {
    return;
  }
}

function readOfflineCards() {
  try {
    const owner = localStorage.getItem(ownerKey);
    const cards = owner ? JSON.parse(localStorage.getItem(`neriva-offline-cards:${owner}`) || "[]") : [];
    const key = `neriva-offline-reviewed:${owner}`;
    const attempts = JSON.parse(localStorage.getItem(key) || "[]");
    return {
      key, owner: owner || "", pending: owner ? pendingAttempts(owner).length : 0,
      cards: Array.isArray(cards) ? cards.filter((card): card is Card => typeof card?.id === "string" && typeof card.title === "string" && typeof card.answer === "string") : [],
      reviewed: Array.isArray(attempts) ? attempts.filter((id): id is string => typeof id === "string") : [],
    };
  } catch {
    return { key: "", owner: "", pending: 0, cards: [], reviewed: [] };
  }
}

export function OfflineReview({ russian }: { russian: boolean }) {
  const [deck] = useState(readOfflineCards);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    function checkOwner() {
      try {
        if (localStorage.getItem(ownerKey) !== deck.owner) setClosed(true);
      } catch {
        setClosed(true);
      }
    }
    checkOwner();
    window.addEventListener("storage", checkOwner);
    window.addEventListener("pageshow", checkOwner);
    return () => {
      window.removeEventListener("storage", checkOwner);
      window.removeEventListener("pageshow", checkOwner);
    };
  }, [deck.owner]);
  const [pending, setPending] = useState(deck.pending);
  const [reviewed, setReviewed] = useState(deck.reviewed);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const card = deck.cards[index];
  if (closed || !card) return null;

  function advance(remembered: boolean) {
    try {
      if (!deck.owner || localStorage.getItem(ownerKey) !== deck.owner) throw new Error("Account changed");
      const attempt: Attempt = { id: crypto.randomUUID(), card: card.id, remembered };
      localStorage.setItem(attemptPrefix(deck.owner) + attempt.id, JSON.stringify(attempt));
    } catch {
      setSaveFailed(true);
      return;
    }
    setPending(count => count + 1);
    if (remembered && !reviewed.includes(card.id)) {
      const next = [...reviewed, card.id];
      try {
        localStorage.setItem(deck.key, JSON.stringify(next));
      } catch { /* The attempt is already durable. */ }
      setReviewed(next);
    }
    setSaveFailed(false);
    setRevealed(false);
    setIndex((index + 1) % deck.cards.length);
  }

  return (
    <div className="offline-review">
      <p>{russian ? "Отработано на этом устройстве" : "Reviewed on this device"}: {reviewed.filter((id) => deck.cards.some((item) => item.id === id)).length}</p>
      {pending > 0 && <p role="status">{russian ? "Ожидают синхронизации" : "Pending sync"}: {pending}</p>}
      <h2 dir="auto">{card.title}</h2>
      {revealed ? (
        <>
          <p dir="auto">{card.answer}</p>
          <Button type="button" onClick={() => advance(true)}>{russian ? "Вспомнил" : "I remembered"}</Button>{" "}
          <Button type="button" variant="outline" onClick={() => advance(false)}>{russian ? "Повторить позже" : "Review later"}</Button>
        </>
      ) : <Button type="button" onClick={() => setRevealed(true)}>{russian ? "Показать ответ" : "Show answer"}</Button>}
      {saveFailed && <p role="status">{russian ? "Не удалось сохранить результат." : "Could not save the result."}</p>}
    </div>
  );
}
