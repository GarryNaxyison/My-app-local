import type { PhrasebookItem, SessionData } from "./types";

export type SessionChange = SessionData | null | ((previous: SessionData | null) => SessionData | null);
export type SessionScope = { session: SessionData | null; generation: number; closing: boolean };

export function notesOwner(session: SessionData | null) {
  if (!session?.authenticated || !session.user) return null;
  const login = session.account?.login?.trim();
  const telegram = session.user.telegram_account?.id;
  if (!login && !telegram) return null;
  return JSON.stringify([login || "", telegram || 0, session.user.created_at || ""]);
}

// Check inside React's functional updater: a switch may already be queued when a
// response arrives. A generation, not just a login, also rejects A -> B -> A.
export function applySession(current: SessionScope, generation: number, change: SessionChange): SessionScope {
  if (current.closing || current.generation !== generation) return current;
  const session = typeof change === "function" ? change(current.session) : change;
  if (session === current.session) return current;
  const changed = notesOwner(current.session) !== notesOwner(session)
    || Boolean(current.session?.authenticated) !== Boolean(session?.authenticated);
  return { session, generation: changed ? generation + 1 : generation, closing: false };
}

export function closeSession(current: SessionScope, generation: number): SessionScope {
  if (current.closing || current.generation !== generation) return current;
  return { session: null, generation: generation + 1, closing: true };
}

export function applyNotes(current: SessionScope, generation: number, items: PhrasebookItem[]): SessionScope {
  return applySession(current, generation, (session) => {
    if (!session?.user || !notesOwner(session)) return session;
    return { ...session, user: { ...session.user, phrasebook: items } };
  });
}

// Cookies are HttpOnly. Signal only that this origin's session may have changed,
// never the account or any credential. Other tabs must verify with the server.
export const BROWSER_AUTH_CHANGE_KEY = "neriva-auth-change-v1";
type AuthMarkerStore = () => Pick<Storage, "getItem" | "setItem">;
const browserStore: AuthMarkerStore = () => window.localStorage;

export function browserAuthMarker(store: AuthMarkerStore = browserStore) {
  try { return store().getItem(BROWSER_AUTH_CHANGE_KEY) ?? ""; }
  catch { return ""; }
}

export function isBrowserAuthCurrent(marker: string, store?: AuthMarkerStore) {
  return browserAuthMarker(store) === marker;
}

export function publishBrowserAuthChange(store: AuthMarkerStore = browserStore) {
  try {
    const marker = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
    store().setItem(BROWSER_AUTH_CHANGE_KEY, marker);
    return marker;
  } catch {
    return browserAuthMarker(store);
  }
}
