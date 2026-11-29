// Service Worker: hält die App-Hülle offline bereit. Gerätedaten kommen immer frisch vom Vermittler.
const VERSION = "licht-1.0.3";
const HUELLE = ["./", "index.html", "manifest.json", "icon-32.png", "icon-180.png", "icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(HUELLE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // Vermittler und Schriften nicht abfangen
  // Netz zuerst, damit neue Versionen sofort ankommen; ohne Netz aus dem Speicher
  e.respondWith(
    fetch(e.request).then(r => {
      const kopie = r.clone();
      caches.open(VERSION).then(c => c.put(e.request, kopie));
      return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match("index.html")))
  );
});
