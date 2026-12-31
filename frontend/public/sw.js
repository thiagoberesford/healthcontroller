/* Service worker da PWA.
   - Navegações (HTML): network-first — o GitHub Pages serve o index.html com
     cache-control max-age=600 e os assets com hash antigo dão 404 após cada
     deploy; com network-first o HTML é sempre o atual e os assets existem.
     Sem rede, cai no cache (modo offline básico).
   - Assets same-origin (hash no nome = imutáveis): cache-first.
   - Resto (Supabase, wger, …): pass-through. */
const CACHE = "hc-v3";

self.addEventListener("install", (e) => {
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  /* navegação: network-first, fallback para a shell em cache */
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req, { cache: "no-cache" })
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match(`${self.registration.scope}index.html`))),
    );
    return;
  }

  /* assets same-origin: cache-first (hash immutable) */
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })),
    );
    return;
  }

  /* cross-origin: pass-through */
});
