// SpediPro – Service Worker
// Bei jeder Änderung an den Dateien unten die Versionsnummer erhöhen,
// damit installierte Apps die neue Fassung laden.
const CACHE = "spedipro-v2";

const DATEIEN = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/win98.css",
  "js/main.js",
  "icons/start.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
  "icons/icon-maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(DATEIEN)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((namen) => Promise.all(namen.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// Erst Netz, bei Offline aus dem Cache – so sind Updates sofort sichtbar.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then((antwort) => {
        if (antwort.ok && new URL(event.request.url).origin === self.location.origin) {
          const kopie = antwort.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, kopie));
        }
        return antwort;
      })
      .catch(() => caches.match(event.request).then((r) => r || caches.match("index.html")))
  );
});
