/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// Service worker: caches the app shell so Stillpoint works offline after the
// first visit. Network first, cache as the fallback, so updates arrive as soon
// as the device is online.
const VERSION = "0.2.0";
const CACHE = `stillpoint-${VERSION}`;
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon.svg",
  "./styles/app.css",
  "./fonts/lora-latin-wght-normal.woff2",
  "./fonts/lora-latin-400-italic.woff2",
  "./fonts/raleway-latin-500-normal.woff2",
  "./fonts/raleway-latin-600-normal.woff2",
  "./src/app/main.js",
  "./src/app/dom.js",
  "./src/app/effects.js",
  "./src/app/views.js",
  "./src/core/dates.js",
  "./src/core/format.js",
  "./src/core/stats.js",
  "./src/core/storage.js",
  "./src/core/tasks.js",
  "./src/core/timer.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("stillpoint-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match("./index.html")),
      ),
  );
});
