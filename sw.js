// Offline support. The whole app is cached when a release installs, and requests are
// answered from that cache, so the app opens instantly and without a connection.
// Sync requests go straight to the network. Install is the only writer: a cache never holds files from two releases. A new
// release is picked up when the browser sees a changed sw.js (bump VERSION).

const VERSION = "caltrack-2.2.0";
const SHELL = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/tokens.css",
  "css/base.css",
  "css/components.css",
  "css/views.css",
  "fonts/source-serif-4-latin.woff2",
  "fonts/source-serif-4-greek.woff2",
  "img/grain.png",
  "js/main.js",
  "js/store.js",
  "js/model.js",
  "js/calc.js",
  "js/format.js",
  "js/backup.js",
  "js/ui/dom.js",
  "js/ui/parts.js",
  "js/ui/sheet.js",
  "js/ui/zoom.js",
  "js/ui/charts.js",
  "js/sheets/picker.js",
  "js/sheets/editors.js",
  "js/sheets/option-editor.js",
  "js/sheets/progress-sheet.js",
  "js/sheets/sync-sheet.js",
  "js/sync/github.js",
  "js/sync/crypto.js",
  "js/sync/payload.js",
  "js/sync/engine.js",
  "js/views/week.js",
  "js/views/day.js",
  "js/views/trends.js",
  "js/views/food.js",
  "js/views/settings.js",
  "js/views/welcome.js",
  "js/views/year.js",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION)
    // Skip the browser's own cache, or a fresh release could be stored with stale files.
    .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(VERSION)
      .then((cache) => cache.match(request, { ignoreSearch: true }))
      .then((cached) => cached || fetch(request)));
});
