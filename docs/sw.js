// Service worker de Tandem : cache de l'application et notifications push.
const VERSION = "202612072159";
const CACHE = `tandem-${VERSION}`;
const SHELL = ["./", "./index.html", `./app.js?v=${VERSION}`, `./app.css?v=${VERSION}`, `./theme.js?v=${VERSION}`, "./manifest.webmanifest", "./icons/icon-192.png", "./icons/apple-touch-icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
});
// La nouvelle version s'applique quand l'appli passe en arrière-plan (message « apply »), ou au prochain lancement.
self.addEventListener("message", (e) => { if (e.data === "apply") self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // Réseau d'abord pour la page, cache d'abord pour les fichiers versionnés.
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).catch(() => caches.match("./index.html")));
    return;
  }
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) caches.open(CACHE).then((c) => c.put(e.request, res.clone()));
      return res;
    })),
  );
});

self.addEventListener("push", (e) => {
  let msg = { title: "Tandem", body: "" };
  try { msg = { ...msg, ...e.data.json() }; } catch { msg.body = e.data ? e.data.text() : ""; }
  e.waitUntil(self.registration.showNotification(msg.title, {
    body: msg.body,
    tag: msg.tag,
    icon: "./icons/icon-192.png",
    badge: "./icons/icon-192.png",
    data: { url: msg.url || "#/" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = new URL(self.registration.scope + (e.notification.data?.url || ""), self.location.href).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if ("focus" in c) {
        await c.focus();
        c.postMessage({ type: "navigate", url: e.notification.data?.url || "#/" });
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});
