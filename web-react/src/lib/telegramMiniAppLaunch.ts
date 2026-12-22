type TelegramMiniAppWindow = Window & {
  Telegram?: { WebApp?: { initData?: unknown; ready?: unknown } };
  TelegramWebviewProxy?: { postEvent?: unknown };
  webkit?: { messageHandlers?: { performAction?: { postMessage?: unknown } } };
};

const INIT_DATA_LIMIT = 16384;
const isTelegramLaunchKey = (key: string) => /^tgWebApp[A-Za-z0-9_]*$/.test(key);

function removeTelegramFields(raw: string): { changed: boolean; kept: string; fields: URLSearchParams } {
  const fields = new URLSearchParams();
  const kept: string[] = [];
  let changed = false;
  for (const part of raw.split("&")) {
    const parsed = new URLSearchParams(part);
    const key = parsed.keys().next().value;
    if (typeof key === "string" && isTelegramLaunchKey(key)) {
      changed = true;
      fields.append(key, parsed.get(key) ?? "");
    } else {
      kept.push(part);
    }
  }
  return { changed, kept: kept.join("&"), fields };
}

function validCandidate(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= INIT_DATA_LIMIT
    && new TextEncoder().encode(value).length <= INIT_DATA_LIMIT;
}

function embeddedTelegramContext(w: TelegramMiniAppWindow): boolean {
  try {
    return w.parent !== w
      || typeof w.TelegramWebviewProxy?.postEvent === "function"
      || typeof w.webkit?.messageHandlers?.performAction?.postMessage === "function";
  } catch {
    return false;
  }
}

/**
 * Capture the proof once in App bootstrap memory and synchronously sanitize its
 * URL before analytics or navigation. Do not use initDataUnsafe as identity.
 * Presence of SDK or bridge markers is only a client UX hint; server HMAC and
 * explicit consent are still required. No network calls, persistent storage,
 * analytics, account switching or implicit POST are performed here.
 */
export function captureTelegramMiniAppLaunch(browserWindow: Window = window): string | null {
  const w = browserWindow as TelegramMiniAppWindow;
  let url: URL;
  try {
    url = new URL(w.location.href);
  } catch {
    return null;
  }
  const fragment = removeTelegramFields(url.hash.slice(1));
  const search = removeTelegramFields(url.search.slice(1));
  if (fragment.changed || search.changed) {
    if (fragment.changed) url.hash = fragment.kept;
    if (search.changed) url.search = search.kept;
    try {
      w.history.replaceState(w.history.state, "", url.href);
    } catch {
      // If the proof cannot be removed from the address, never use it.
      return null;
    }
  }

  // Do not trust any query-string copy; it may already be recorded by proxies.
  if (search.fields.has("tgWebAppData")) return null;
  const hashes = fragment.fields.getAll("tgWebAppData");
  if (hashes.length > 1) return null;
  const hashProof = hashes[0];
  let sdkProof: unknown;
  try {
    sdkProof = w.Telegram?.WebApp?.initData;
  } catch {
    return null;
  }
  if (sdkProof !== undefined && sdkProof !== null && sdkProof !== "") {
    if (!validCandidate(sdkProof) || (hashProof !== undefined && hashProof !== sdkProof)) return null;
    return sdkProof;
  }
  if (!validCandidate(hashProof) || !embeddedTelegramContext(w)) return null;
  const versions = fragment.fields.getAll("tgWebAppVersion");
  const platforms = fragment.fields.getAll("tgWebAppPlatform");
  if (versions.length !== 1 || !/^\d+(\.\d+){1,2}$/.test(versions[0])) return null;
  if (platforms.length !== 1 || !/^[a-z][a-z0-9_-]{0,31}$/i.test(platforms[0])) return null;
  return hashProof;
}

export function notifyTelegramMiniAppReady(browserWindow: Window = window): void {
  const w = browserWindow as TelegramMiniAppWindow;
  try {
    const app = w.Telegram?.WebApp;
    if (typeof app?.ready === "function") app.ready();
  } catch {
    // Missing or incompatible Telegram bridge should not break normal login.
  }
}
