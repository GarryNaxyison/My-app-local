import { expect, test } from "@playwright/test";
import { applyNotes, applySession, BROWSER_AUTH_CHANGE_KEY, browserAuthMarker, closeSession, isBrowserAuthCurrent, notesOwner, publishBrowserAuthChange } from "../src/lib/scopedSession";
import type { SessionScope } from "../src/lib/scopedSession";
import type { SessionData } from "../src/lib/types";

function profile(login: string, created = "first"): SessionData {
  return {
    authenticated: true,
    account: { login },
    user: { created_at: created, phrasebook: [{ id: "same-id", phrase: login }] },
  };
}

const start: SessionScope = { session: profile("A"), generation: 1, closing: false };
const late = [{ id: "late", phrase: "A late response" }];

test("switch blocks late Notes save, delete, profile read and user patch", () => {
  const next = applySession(start, 1, profile("B"));
  expect(applyNotes(next, 1, late)).toBe(next);
  expect(applyNotes(next, 1, [])).toBe(next);
  expect(applySession(next, 1, profile("A"))).toBe(next);
  expect(applySession(next, 1, () => profile("A"))).toBe(next);
  expect(next.session?.user?.phrasebook?.[0].phrase).toBe("B");
});

test("returning to the same profile does not revive an old request", () => {
  for (const other of [profile("B"), { authenticated: false }, null]) {
    const away = applySession(start, 1, other);
    const back = applySession(away, away.generation, profile("A"));
    expect(applyNotes(back, 1, late)).toBe(back);
    expect(applyNotes(back, back.generation, late).session?.user?.phrasebook).toEqual(late);
  }
});

test("logout immediately invalidates both session reads and Notes writes", () => {
  const closing = closeSession(start, 1);
  expect(closing.session).toBeNull();
  expect(applySession(closing, 1, profile("A"))).toBe(closing);
  expect(applyNotes(closing, 1, late)).toBe(closing);
  expect(applySession(closing, closing.generation, profile("B"))).toBe(closing);
});

test("deleted or ownerless profiles cannot inherit Notes", () => {
  const recreated = applySession(start, 1, profile("A", "second"));
  expect(applyNotes(recreated, 1, late)).toBe(recreated);
  const anonymous = applySession(start, 1, { authenticated: true, user: {} });
  expect(notesOwner(anonymous.session)).toBeNull();
  expect(applyNotes(anonymous, anonymous.generation, late)).toBe(anonymous);
  const telegram = applySession(anonymous, anonymous.generation, { authenticated: true, user: { telegram_account: { id: 42 } } });
  expect(notesOwner(telegram.session)).not.toBeNull();
});

test("ordinary profile refresh keeps valid writes and deletion isolated", () => {
  const refreshed = applySession(start, 1, profile("A"));
  const saved = applyNotes(refreshed, 1, late);
  expect(saved.session?.user?.phrasebook).toEqual(late);
  expect(applyNotes(saved, 1, []).session?.user?.phrasebook).toEqual([]);
  expect(start.session?.user?.phrasebook?.[0].phrase).toBe("A");
});

test("an auth change in another tab invalidates old Notes before the storage event", () => {
  const values = new Map<string, string>();
  const store = () => ({
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  });
  const oldTab = browserAuthMarker(store);
  const first = publishBrowserAuthChange(store);
  expect(isBrowserAuthCurrent(oldTab, store)).toBe(false);
  expect(isBrowserAuthCurrent(first, store)).toBe(true);
  expect([...values.keys()]).toEqual([BROWSER_AUTH_CHANGE_KEY]);

  // A second change (even back to the first account) invalidates the first marker.
  const second = publishBrowserAuthChange(store);
  expect(second).not.toBe(first);
  expect(isBrowserAuthCurrent(first, store)).toBe(false);
  expect(isBrowserAuthCurrent(browserAuthMarker(store), store)).toBe(true);
});

test("disabled storage does not turn the tab signal into an auth failure", () => {
  const denied = () => { throw new Error("Storage disabled"); };
  expect(publishBrowserAuthChange(denied)).toBe("");
  expect(isBrowserAuthCurrent("", denied)).toBe(true);
});
