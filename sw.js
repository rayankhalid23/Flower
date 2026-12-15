// الشبكة أولاً، ولو مقطوعة نرجعوا للنسخة المحفوظة. الفيديو ما يتحفظش.
const CACHE = "enaam-demo-3";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const r = e.request;
  if(r.method !== "GET" || r.headers.has("range") || new URL(r.url).origin !== location.origin || r.url.endsWith(".mp4")) return;
  e.respondWith(fetch(r).then(res => {
    if(res.status === 200){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)).catch(() => {}); }
    return res;
  }).catch(() => caches.match(r, {ignoreSearch:true}).then(m => m || Response.error())));
});
