const CACHE_NAME = "neriva-app-static-v4";
const SHELL_PATH = "/app/";
const BRAND_ASSETS = ["neriva-symbol.png", "neriva-wordmark.png", "neriva-icon-192.png"];
const NETWORK_SHELL_PATHS = new Set([SHELL_PATH, "/app/index.html", "/app/mobile", "/app/desktop"]);

function isBuildAsset(url) {
  return /^\/app\/assets\/[\w-]+-[\w-]{8}\.(?:js|css)$/.test(url.pathname);
}

function isBrandAsset(url) {
  return BRAND_ASSETS.some((name) => url.pathname === `/app/assets/${name}`);
}

function validAsset(path, response) {
  if (!response?.ok || response.redirected || response.status !== 200) return false;
  const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (path.endsWith(".css")) return type === "text/css";
  if (path.endsWith(".js")) return /^(application|text)\/(javascript|ecmascript)$/.test(type);
  return type === "image/png";
}

async function storeAsset(cache, request, response) {
  if (validAsset(new URL(request.url).pathname, response)) {
    await cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

async function cacheShell(cache, response) {
  if (!response.ok || response.redirected || !response.headers.get("content-type")?.includes("text/html")) return;
  const html = await response.clone().text();
  const entryAssets = new Set();
  for (const [, attribute] of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)) {
    const url = new URL(attribute, self.location.origin);
    if (url.origin === self.location.origin && isBuildAsset(url)) entryAssets.add(url.pathname);
  }
  if (!entryAssets.size) return;

  const assetsReady = await Promise.all([...entryAssets].map(async (path) => {
    if (validAsset(path, await cache.match(path, { ignoreVary: true }))) return true;
    const asset = await fetch(path);
    if (!validAsset(path, asset)) return false;
    await cache.put(path, asset);
    return true;
  }));
  if (!assetsReady.every(Boolean)) return false;
  await cache.put(SHELL_PATH, response);
  return true;
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Reject an incomplete installation so the active worker keeps its working cache.
    const shell = await fetch(SHELL_PATH, { cache: "reload" });
    if (!await cacheShell(cache, shell)) throw new Error("Incomplete offline shell");
    await Promise.allSettled(BRAND_ASSETS.map(async name => {
      const request = new Request(new URL(`/app/assets/${name}`, self.location.origin));
      await storeAsset(cache, request, await fetch(request));
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    if (self.registration.navigationPreload) {
      await self.registration.navigationPreload.enable().catch(() => undefined);
    }
    // Drop only earlier NERIVA shell caches. Offline decks live separately.
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE_NAME && /^(?:neriva-app-static-|poliglot-v2-static-shell-)/.test(key)).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate" && NETWORK_SHELL_PATHS.has(url.pathname)) {
    const network = (async () => {
      const preload = await Promise.resolve(event.preloadResponse).catch(() => undefined);
      return preload || fetch(request);
    })();
    if (url.pathname === SHELL_PATH && !url.searchParams.has("shell")) {
      const offlineShell = network.then((response) => response.clone());
      event.waitUntil(offlineShell.then(async (response) => cacheShell(await caches.open(CACHE_NAME), response)).catch(() => undefined));
    }
    event.respondWith(network.catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(SHELL_PATH)) || Response.error();
    }));
    return;
  }

  if (!url.search && (isBuildAsset(url) || isBrandAsset(url))) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      // These same-origin URLs identify one asset, including for module requests with Origin.
      const cached = await cache.match(url.pathname, { ignoreVary: true });
      if (validAsset(url.pathname, cached)) return cached;
      return storeAsset(cache, request, await fetch(request));
    })());
  }
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") event.waitUntil(self.skipWaiting());
});
