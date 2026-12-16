// SpediPro – Service Worker
// Die Versionsnummer kommt aus js/version.js. Ändert sie sich, erkennt der
// Browser einen neuen Service Worker, lädt alles neu und räumt alte Caches weg.
importScripts("js/version.js");
const CACHE = "spedipro-" + self.SPEDIPRO_VERSION;

const DATEIEN = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/win98.css",
  "vendor/leaflet/leaflet.css",
  "vendor/leaflet/leaflet.js",
  "vendor/leaflet/images/layers.png",
  "vendor/leaflet/images/layers-2x.png",
  "js/version.js",
  "js/core/apps.js",
  "js/core/spiel.js",
  "js/core/welt.js",
  "js/core/fenster.js",
  "js/core/desktop.js",
  "js/apps/disposition/disposition.js",
  "js/apps/disposition/disposition.css",
  "js/apps/disposition/symbol.svg",
  "js/apps/disposition/lkw.svg",
  "js/apps/disposition/depot.svg",
  "js/apps/disposition/paket.svg",
  "js/apps/disposition/ziel.svg",
  "js/apps/info/info.js",
  "js/apps/info/symbol.svg",
  "js/main.js",
  "icons/start.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
  "icons/icon-maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(DATEIEN.map((d) => new Request(d, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((namen) => Promise.all(namen.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// Erst Netz (am Browser-Cache vorbei geprüft), bei Offline aus dem Cache.
self.addEventListener("fetch", (event) => {
  const anfrage = event.request;
  if (anfrage.method !== "GET") return;
  const eigene = new URL(anfrage.url).origin === self.location.origin;

  // Bilder ändern sich selten: erst Cache, sonst Netz
  if (eigene && /\.(png|svg)$/.test(new URL(anfrage.url).pathname)) {
    event.respondWith(
      caches.match(anfrage).then((r) => r || fetch(anfrage).then((antwort) => {
        if (antwort.ok) {
          const kopie = antwort.clone();
          caches.open(CACHE).then((cache) => cache.put(anfrage, kopie));
        }
        return antwort;
      }))
    );
    return;
  }

  event.respondWith(
    // (Seitenaufrufe lassen sich nicht mit neuen Optionen kopieren, daher über die URL)
    fetch(eigene ? anfrage.url : anfrage, eigene ? { cache: "no-cache" } : undefined)
      .then((antwort) => {
        if (antwort.ok && eigene) {
          const kopie = antwort.clone();
          caches.open(CACHE).then((cache) => cache.put(anfrage, kopie));
        }
        return antwort;
      })
      .catch(() => caches.match(anfrage).then((r) => r || caches.match("index.html")))
  );
});
