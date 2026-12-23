/* Qazir Travel — офлайн-режим (service worker).
   Страница: сначала сеть (чтобы сразу видеть обновления). Сети нет или она «висит» — сохранённая копия.
   Фото, иконки, шрифты: из кэша, а если их нет — из сети с сохранением.
   VERSION меняет build.sh / build.ps1 при каждой сборке: так телефоны получают новую версию.
   MEDIA — кэш фото: он переживает сборки. Если фото заменили под тем же именем, номер нужно увеличить —
   иначе у старых клиентов останется прежний снимок (tools/fetch_photos.py делает это сам). */
const VERSION = "qz-947b026c0d";
const MEDIA = "qz-media-11";
const CORE = ["index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png",
  "fonts/onest-cyrillic.woff2", "fonts/onest-cyrillic-ext.woff2", "fonts/onest-latin.woff2", "fonts/onest-latin-ext.woff2"];
const WAIT = 5000; // столько ждём ответа сети, если есть сохранённая копия (роуминг, слабый Wi-Fi)
const HOME = new URL("./", self.location).pathname;

self.addEventListener("install", (e) => {
  // reload — мимо HTTP-кэша браузера: иначе сразу после обновления сайта сохранилась бы прежняя страница
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE.map((u) => new Request(u, {cache: "reload"})))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== MEDIA).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const keep = (cache, req, copy) => caches.open(cache).then((c) => c.put(req, copy)).catch(() => {}); // нет места — просто не сохраняем

async function openPage(net) {
  const saved = await caches.match("index.html");
  if (!saved) return net;
  const r = await Promise.race([net.catch(() => null), new Promise((ok) => setTimeout(ok, WAIT, null))]);
  return r && (r.ok || r.type === "opaqueredirect") ? r : saved;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url), same = url.origin === self.location.origin;

  if (req.mode === "navigate") {
    // только само приложение: фото или QR-код, открытые отдельной вкладкой, не должны попасть на место index.html
    if (!same || (url.pathname !== HOME && url.pathname !== HOME + "index.html")) return;
    let copy = null;
    const net = fetch(req).then((r) => { if (r.ok) copy = r.clone(); return r; });
    e.waitUntil(net.then(() => copy && keep(VERSION, "index.html", copy)).catch(() => {}));
    e.respondWith(openPage(net));
    return;
  }

  const fonts = /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!same && !fonts) return; // остальное (курс валют, Wikimedia, Telegram) — напрямую

  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => {
    // CSS шрифтов Google приходит «непрозрачным» (opaque) — его тоже сохраняем, он маленький
    if (r.ok || (fonts && r.type === "opaque")) e.waitUntil(keep(same && !url.pathname.includes("/photos/") ? VERSION : MEDIA, req, r.clone()));
    return r;
  })));
});
