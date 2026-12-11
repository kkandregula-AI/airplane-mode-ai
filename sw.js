/* Airplane Mode AI - service worker
   Caches the app shell and the web-llm library files so the whole app opens offline.
   Model weights are cached separately by web-llm itself (Cache Storage), so they are not touched here. */
const VERSION = "aimode-v16";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("aimode-") && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const isLib = url.hostname === "cdn.jsdelivr.net";
  if (!sameOrigin && !isLib) return; // model files, wasm etc. are handled by web-llm's own cache

  if (isLib) {
    // Library files are versioned and immutable: cache first.
    e.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
        return res;
      }))
    );
    return;
  }

  // The app page and scripts: network first (so a new version shows up on the very next open), cache when offline.
  e.respondWith(
    new Promise(resolve => {
      let done = false;
      const fromCache = () => caches.match(req, { ignoreSearch: true }).then(hit => hit || (req.mode === "navigate" ? caches.match("./index.html") : undefined));
      const t = setTimeout(() => { if (!done) fromCache().then(h => { if (h && !done) { done = true; resolve(h); } }); }, 3500);
      fetch(req, { cache: "no-cache" }).then(res => {
        if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
        if (!done) { done = true; clearTimeout(t); resolve(res); }
      }).catch(() => { clearTimeout(t); fromCache().then(h => { if (!done) { done = true; resolve(h || Response.error()); } }); });
    })
  );
});

self.addEventListener("message", e => { if (e.data === "SKIP_WAITING") self.skipWaiting(); });
