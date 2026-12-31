// ደቦ ሀብ — ቀላል Service Worker (መተግበሪያ ሆኖ እንዲጫን እና ፈጣን እንዲከፈት)
const C = "debo-v14";
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(["/"]).catch(() => {}))); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin || r.url.includes("/api/")) return;
  e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)).catch(() => {}); return res; })
    .catch(() => caches.match(r).then(m => m || caches.match("/"))));
});

// ===== የስልክ ኖቲፊኬሽን (Web Push) =====
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: "ደቦ", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "ደቦ", {
    body: d.body || "", icon: "/favicon-192.png", badge: "/favicon-96.png", data: { url: d.url || "/" }, vibrate: [120, 60, 120], tag: d.tag || undefined
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => {
    for (const w of ws) { if (w.url.split("#")[0].split("?")[0] === url.split("#")[0].split("?")[0] && "focus" in w) return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
