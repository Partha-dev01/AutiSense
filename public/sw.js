/*
 * AutiSense service worker (hand-rolled, bundler-agnostic).
 *
 * Next 16 builds with Turbopack, which doesn't run Workbox/Serwist's webpack
 * SW step, so this is a plain, dependency-free SW served as a static file.
 *
 * Strategy:
 *  - Pages: network-first, so the per-request nonce CSP + COOP/COEP headers stay
 *    fresh online. Every page that loads is saved together with the files it
 *    needs; offline (or on a stalled connection) the saved copy of THAT page is
 *    used. A page that was never saved goes to /offline.
 *  - After sign-in the app asks (SAVE_PAGES) for the kid home and all games.
 *  - /_next/static: cache-first (content-hashed).
 *  - Fonts, logo, icons: cached copy first, refreshed in the background.
 *  - ONNX models: cache-first. The ONNX runtime is network-first, because its
 *    file name does not change between versions; it is only kept for offline use
 *    when someone asks for it (SAVE_CAMERA).
 *  - /api/* and other origins: never touched.
 *
 * Page HTML holds no personal data: the session and all child data are read in
 * the browser after load.
 */
const PAGE_CACHE = "autisense-pages-v2";
const ASSET_CACHE = "autisense-assets-v2";
const STATIC_CACHE = "autisense-static-v1";
const MODEL_CACHE = "autisense-models-v1"; // unchanged name: ~49 MB must not be downloaded again

const OFFLINE_PAGE = "/offline";
const CORE_ASSETS = [
  "/fonts/Fredoka-Variable.woff2",
  "/fonts/Nunito-Variable.woff2",
  "/logo.jpeg",
  "/icon.svg",
  "/icon-192.png",
  "/manifest.webmanifest",
];
const CAMERA_FILES = [
  "/ort-wasm/ort-wasm-simd-threaded.jsep.mjs",
  "/ort-wasm/ort-wasm-simd-threaded.jsep.wasm",
];
// Server redirects, repeated here because the server can't answer offline.
const ALIASES = {
  "/dashboard": "/kid-dashboard",
  "/games/social-stories": "/kid-dashboard/games/social-stories-v2",
};
const STALLED_AFTER_MS = 6000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // Best effort: a failure here must not stop the worker from installing.
      const assets = await caches.open(ASSET_CACHE);
      await Promise.allSettled(CORE_ASSETS.map((u) => assets.add(u)));
      await Promise.allSettled([savePage(OFFLINE_PAGE), savePage("/")]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([PAGE_CACHE, ASSET_CACHE, STATIC_CACHE, MODEL_CACHE]);
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith("autisense-") && !keep.has(k)).map((k) => caches.delete(k)),
      );
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable();
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Google OAuth, map tiles → network
  const path = url.pathname;
  if (path.startsWith("/api/")) return; // includes OAuth redirects, which are navigations

  if (req.mode === "navigate") {
    event.respondWith(openPage(event, url));
  } else if (path.startsWith("/models/") && path.endsWith(".onnx")) {
    event.respondWith(cacheFirst(req, MODEL_CACHE, { ignoreSearch: true }));
  } else if (path.startsWith("/ort-wasm/")) {
    event.respondWith(networkThenCache(req, MODEL_CACHE));
  } else if (path.startsWith("/_next/static/") && req.destination === "worker") {
    event.respondWith(workerScript(req));
  } else if (path.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(req, STATIC_CACHE));
  } else if (path.startsWith("/fonts/") || CORE_ASSETS.includes(path)) {
    event.respondWith(cacheThenRefresh(event, path));
  }
  // Everything else same-origin → network
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  const reply = (msg) => event.ports[0] && event.ports[0].postMessage(msg);
  if (data.type === "SAVE_PAGES" && Array.isArray(data.paths)) {
    event.waitUntil(savePages(data.paths.filter(isPagePath), reply));
  } else if (data.type === "SAVE_CAMERA" && Array.isArray(data.models)) {
    const models = data.models.filter((m) => /^\/models\/[\w.-]+\.onnx$/.test(m));
    event.waitUntil(saveCamera(models, reply));
  }
});

// ─── Pages ──────────────────────────────────────────────────────────────────

function isPagePath(p) {
  return typeof p === "string" && /^\/(?!\/)/.test(p) && !p.startsWith("/api/");
}

function isSavablePage(res) {
  return (
    res && res.status === 200 && res.type === "basic" && !res.redirected &&
    (res.headers.get("content-type") || "").includes("text/html")
  );
}

async function savedPage(path) {
  const cache = await caches.open(PAGE_CACHE);
  // Next sends "Vary: rsc, …", so a plain match would never hit.
  return cache.match(path, { ignoreSearch: true, ignoreVary: true });
}

async function openPage(event, url) {
  const path = url.pathname;
  const fromNetwork = (async () => {
    const res = (await event.preloadResponse) || (await fetch(event.request));
    // Sign-in pages are useless offline, so they are not kept.
    if (isSavablePage(res) && !path.startsWith("/auth/")) {
      event.waitUntil(storePage(path, res.clone()).catch(() => {}));
    }
    return res;
  })();
  fromNetwork.catch(() => {}); // handled below; avoids an unhandled rejection after a timeout
  event.waitUntil(fromNetwork.then(() => {}, () => {}));

  try {
    const saved = await savedPage(path);
    if (!saved) return await fromNetwork;
    const stalled = new Promise((resolve) => setTimeout(resolve, STALLED_AFTER_MS, null));
    const res = await Promise.race([fromNetwork, stalled]);
    return res && res.status < 500 ? res : saved;
  } catch (_) {
    const saved = await savedPage(path);
    if (saved) return saved;
    if (ALIASES[path]) return Response.redirect(ALIASES[path], 302);
    if (path === OFFLINE_PAGE) return Response.error();
    return Response.redirect(`${OFFLINE_PAGE}?from=${encodeURIComponent(path + url.search)}`, 302);
  }
}

/** Save a page after the files it needs, so a saved page can always start. */
async function storePage(path, res) {
  const html = await res.clone().text();
  const used = await saveFiles(html);
  await (await caches.open(PAGE_CACHE)).put(path, res);
  return used;
}

async function savePage(path) {
  const res = await fetch(path, { credentials: "same-origin", headers: { Accept: "text/html" } });
  if (!isSavablePage(res)) throw new Error(`not savable: ${path} (${res.status})`);
  return storePage(path, res);
}

async function savePages(paths, reply) {
  const used = new Set();
  let done = 0, failed = 0;
  const queue = [...new Set(paths)];
  const worker = async () => {
    for (let path = queue.shift(); path; path = queue.shift()) {
      try {
        (await savePage(path)).forEach((f) => used.add(f));
      } catch (_) {
        failed++;
      }
      done++;
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (!failed) await dropUnusedFiles(used).catch(() => {});
  reply({ done, failed });
}

// ─── Build files ────────────────────────────────────────────────────────────

/** Build files named in a page or script. The ONNX runtime copies in /media are
 *  unused (the app loads /ort-wasm/) and large, so they are skipped. */
function filesIn(text) {
  const found = new Set();
  for (const m of text.matchAll(/static\/(?:chunks|css|media)\/[\w.~/-]+\.(?:js|css|woff2)\b/g)) {
    found.add(`/_next/${m[0]}`);
  }
  return found;
}

/** Fetch (or reuse) every file a page needs, following scripts that load others. */
async function saveFiles(html) {
  const cache = await caches.open(STATIC_CACHE);
  const used = new Set();
  let todo = [...filesIn(html)];
  while (todo.length) {
    const texts = await Promise.all(
      todo.map(async (file) => {
        used.add(file);
        let res = await cache.match(file, { ignoreVary: true });
        if (!res) {
          res = await fetch(file);
          if (!res.ok) throw new Error(`missing build file ${file}`);
          await cache.put(file, res.clone());
        }
        return file.endsWith(".js") ? res.text() : "";
      }),
    );
    todo = [...new Set(texts.flatMap((t) => [...filesIn(t)]))].filter((f) => !used.has(f));
  }
  return used;
}

/** Remove files of older builds that no saved page refers to any more. */
async function dropUnusedFiles(used) {
  const pages = await caches.open(PAGE_CACHE);
  for (const req of await pages.keys()) {
    const res = await pages.match(req, { ignoreVary: true });
    if (res) (await saveFiles(await res.text())).forEach((f) => used.add(f));
  }
  const files = await caches.open(STATIC_CACHE);
  for (const req of await files.keys()) {
    if (!used.has(new URL(req.url).pathname)) await files.delete(req);
  }
}

// ─── Camera screening (opt-in, large) ───────────────────────────────────────

async function saveCamera(models, reply) {
  const cache = await caches.open(MODEL_CACHE);
  const files = [...CAMERA_FILES, ...models];
  let done = 0;
  try {
    for (const file of files) {
      const isModel = file.startsWith("/models/");
      // Models never change under the same name; the runtime is always refreshed.
      if (!isModel || !(await cache.match(file, { ignoreSearch: true }))) await cache.add(file);
      reply({ done: ++done, total: files.length });
    }
    reply({ done, total: files.length, finished: true });
  } catch (_) {
    reply({ done, total: files.length, error: true });
  }
}

// ─── Generic strategies ─────────────────────────────────────────────────────

async function cacheFirst(req, cacheName, matchOpts) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req, matchOpts);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.status === 200) cache.put(req, res.clone());
  return res;
}

/** Turbopack hands a web worker its settings in the address ("#params=…"). A saved
 *  response brings its own address without them, and the camera worker then fails
 *  to start. A rebuilt response has no address, so the requested one is used. */
async function workerScript(req) {
  const res = await cacheFirst(req, STATIC_CACHE);
  const headers = new Headers(res.headers);
  headers.delete("content-encoding"); // the body is already decoded
  headers.delete("content-length");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

async function cacheThenRefresh(event, path) {
  const cache = await caches.open(ASSET_CACHE);
  const refresh = fetch(event.request).then((res) => {
    if (res.status === 200) event.waitUntil(cache.put(path, res.clone()));
    return res;
  });
  const hit = await cache.match(path, { ignoreSearch: true, ignoreVary: true });
  if (!hit) return refresh;
  event.waitUntil(refresh.then(() => {}, () => {}));
  return hit;
}

async function networkThenCache(req, cacheName) {
  try {
    return await fetch(req);
  } catch (err) {
    const hit = await (await caches.open(cacheName)).match(req, { ignoreSearch: true, ignoreVary: true });
    if (hit) return hit;
    throw err;
  }
}
