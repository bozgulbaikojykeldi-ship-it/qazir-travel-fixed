// Офлайн-режим и обновление (sw.js): приложение открывается без сети, при ошибке сервера и когда сеть «висит»;
// фото, открытое отдельной вкладкой, не попадает на место приложения; новая версия приходит сама, фото при этом не теряются.
// Запуск из папки проекта: node tests/pwa_test.mjs   (сам поднимает локальный сервер, внешняя сеть закрыта)
import pw from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const {chromium} = pw;
const ROOT = process.env.QZ_ROOT || process.cwd(), TYPE = {html: "text/html; charset=utf-8", js: "text/javascript", webp: "image/webp", png: "image/png", woff2: "font/woff2", webmanifest: "application/manifest+json"};
let mode = "ok", swText = null; const hits = [];
const server = http.createServer((q, r) => {
  const p = decodeURIComponent(new URL(q.url, "http://x").pathname), f = path.join(ROOT, p === "/" ? "index.html" : p);
  hits.push(p);
  if (mode === "hang") return; // сеть есть, а ответа нет
  if (mode === "error") { r.writeHead(503); r.end("<h1>503</h1>"); return; }
  if (p === "/sw.js" && swText) { r.writeHead(200, {"content-type": TYPE.js, "cache-control": "no-cache"}); r.end(swText); return; }
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, {"content-type": TYPE[f.split(".").pop()] || "application/octet-stream", "cache-control": "max-age=600"}); fs.createReadStream(f).pipe(r);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const HOME = `http://localhost:${server.address().port}/`;
let fails = 0; const errors = [];
const check = (name, ok, extra) => { if (!ok) fails++; console.log(`${ok ? "OK  " : "FAIL"} ${name}${extra ? " — " + String(extra).slice(0, 300) : ""}`); };
const browser = await chromium.launch(), ctx = await browser.newContext({viewport: {width: 390, height: 844}});
await ctx.route((u) => u.hostname !== "localhost", (r) => r.abort());
const page = await ctx.newPage(); page.setDefaultTimeout(15000); page.on("pageerror", (e) => errors.push(e.message));
const isApp = () => page.evaluate(() => !!(window.QZ && document.querySelectorAll("[data-city]").length >= 13)).catch(() => false);
const cached = () => page.evaluate(async () => { const o = {}; for (const k of await caches.keys()) o[k] = (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname); return o; });

await page.goto(HOME); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload();
await page.waitForFunction(() => navigator.serviceWorker.controller);
const c = await cached(), ver = Object.keys(c).find((k) => /^qz-[0-9a-f]{10}$/.test(k));
check("после первого открытия сохранены страница, значки и шрифты", ver && ["/index.html", "/manifest.webmanifest", "/icons/icon-192.png", "/fonts/onest-cyrillic.woff2", "/fonts/onest-cyrillic-ext.woff2", "/fonts/onest-latin.woff2"].every((u) => c[ver].includes(u)), ver);
// посмотрели фото — оно остаётся в телефоне
await page.evaluate(() => { QZ.S.lang = "ru"; QZ.S.cities = ["vienna", "rome"]; QZ.S.view = "result"; QZ.render(); window.scrollTo(0, 600); });
const pic = await page.evaluate(async () => { const u = "photos/" + QZ.photoSlug("Colosseum") + ".webp"; await (await fetch(u)).blob(); await new Promise((r) => setTimeout(r, 300)); return u; });

// сторис: у Праги для вертикального кадра есть отдельный снимок
const story = (id) => page.evaluate(async (id) => {
  const el = document.querySelector("#toast"); el.textContent = "";
  QZ.openStoryStudio({type: "city", id}); const st = QZ.S.st; for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 100)); if (!st.img || document.querySelector("#stLoad").classList.contains("hidden")) { if (st.img && i > 2) break; } }
  return {shot: st.shot, h: st.img && st.img.naturalHeight, said: el.textContent, blob: ((await QZ.stBlob()) || {}).size || 0, miss: T[QZ.S.lang].stLoadFail};
}, id);
const on = await story("prague"); await page.evaluate(async () => { await (await fetch("photos/" + QZ.photoSlug("Paris") + ".webp")).blob(); await new Promise((r) => setTimeout(r, 300)); });
check("сторис: для вертикального кадра берётся отдельный снимок", on.shot === "Prague (story)" && on.h >= 1900, JSON.stringify(on));

await ctx.setOffline(true); await page.goto(HOME).catch(() => {});
check("без интернета приложение открывается", await isApp());
const seen = await story("prague"), part = await story("paris"), none = await story("munich");
check("без интернета сторис: сохранённый снимок, иначе обычное фото места, а если нет и его — честное сообщение",
  seen.shot === "Prague (story)" && seen.h >= 1900 && !seen.said && part.shot === "Paris" && part.h > 600 && !part.said && none.said === none.miss && [seen, part, none].every((x) => x.blob > 20000), JSON.stringify([seen, part, none]));
const off = await page.evaluate(async (u) => { await document.fonts.ready; const im = new Image(); im.src = u; const ok = await im.decode().then(() => im.naturalWidth > 500, () => false); document.querySelector('[data-lang="kk"]').click(); await document.fonts.load("16px Onest", "Ә"); return {font: document.fonts.check("16px Onest", "Әқ"), photo: ok, faces: [...document.fonts].filter((f) => /Onest/.test(f.family) && f.status === "loaded").length}; }, pic);
check("без интернета есть шрифт с казахскими буквами", off.font && off.faces >= 2, JSON.stringify(off));
check("без интернета видно уже просмотренное фото", off.photo);
await page.evaluate(() => { QZ.S.cities = ["vienna", "budapest"]; QZ.S.view = "plan"; QZ.render(); document.querySelector("#go").click(); });
check("без интернета план считается", (await page.locator("#plan .card").count()) >= 5);
await page.goto(HOME + "#trip=2x-paro-d7-p2-20300601"); await page.waitForTimeout(200);
check("без интернета открывается и присланная ссылка", (await page.evaluate(() => QZ.S.cities.join())) === "paris,rome");
await ctx.setOffline(false);

// фото открыли отдельной вкладкой
await page.goto(HOME + pic); await page.goto(HOME); await ctx.setOffline(true); await page.goto(HOME).catch(() => {});
check("фото, открытое в отдельной вкладке, не заменило приложение", await isApp()); await ctx.setOffline(false);
// сервер отвечает ошибкой
mode = "error"; await page.goto(HOME); check("сервер ответил 503 — открывается сохранённая копия", await isApp());
// сеть «висит»
mode = "hang"; const t0 = Date.now(); await page.goto(HOME); const sec = (Date.now() - t0) / 1000;
check("сеть «висит» — через 5 секунд открывается сохранённая копия", (await isApp()) && sec < 8, sec.toFixed(1) + " с"); mode = "ok"; server.closeAllConnections();
// вышла новая версия
swText = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8").replace(/qz-[0-9a-f]{10}/, "qz-0123456789"); await page.goto(HOME);
await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
// ждём, пока новая версия встанет (до 15 с): waitForFunction с async-функцией не ждёт её ответа, поэтому опрашиваем сами
await page.evaluate(async () => { for (let i = 0; i < 100; i++) { const k = await caches.keys(); if (k.includes("qz-0123456789") && k.filter((x) => /^qz-[0-9a-f]{10}$/.test(x)).length === 1) return; await new Promise((r) => setTimeout(r, 150)); } });
const n = await cached(), media = Object.keys(n).find((k) => k.startsWith("qz-media"));
check("новая версия: прежняя страница удалена, новая сохранена", !n[ver] && (n["qz-0123456789"] || []).includes("/index.html"), Object.keys(n).join());
check("новая версия: просмотренные фото остались", media && n[media].some((u) => u.endsWith("/" + pic)), media);
check("нет ошибок JavaScript", !errors.length, errors.join(" | "));
await browser.close(); server.closeAllConnections(); server.close();
console.log(fails ? `\nпровалено: ${fails}` : "\nвсё в порядке"); process.exit(fails ? 1 : 0);
