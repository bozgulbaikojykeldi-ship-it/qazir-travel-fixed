// Telegram Mini App: библиотека Telegram грузится только внутри Telegram; язык, тема, кнопка «Назад» в шапке, ссылки, пересылка
// маршрута, книжка PDF и запуск по коду (startapp) работают через API Telegram. Сам Telegram здесь подменён заглушкой:
// тест проверяет, что приложение зовёт нужные методы, а как это выглядит в настоящем Telegram, видно только на телефоне.
// Запуск из папки проекта: node tests/telegram_test.mjs   (сам поднимает локальный сервер, внешняя сеть закрыта)
import pw from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const {chromium} = pw;
// мини-приложение всегда открывается с сайта, а у file:// память вкладки после перезагрузки ненадёжна — поэтому http
const HTML = fs.readFileSync(process.env.QZ_FILE ? new URL(process.env.QZ_FILE) : path.join(process.cwd(), "index.html"));
const server = http.createServer((q, r) => { const ok = q.url.split("?")[0] === "/"; r.writeHead(ok ? 200 : 404, {"content-type": "text/html; charset=utf-8"}); r.end(ok ? HTML : ""); });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const HOME = `http://localhost:${server.address().port}/`;
const LAUNCH = "tgWebAppData=x&tgWebAppVersion=8.0&tgWebAppPlatform=ios"; // так Telegram открывает мини-приложение
let fails = 0; const errors = [];
const check = (name, ok, extra) => { if (!ok) fails++; console.log(`${ok ? "OK  " : "FAIL"} ${name}${extra ? " — " + String(extra).slice(0, 300) : ""}`); };

function mock() {
  const calls = [], on = {}; let back = null, shown = false;
  const rec = (name) => (...a) => { calls.push([name, ...a]); };
  window.__tg = {calls, shown: () => shown, press: () => back(), emit: (n) => (on[n] || []).forEach((f) => f()), last: (n) => (calls.filter((c) => c[0] === n).pop() || [])[1]};
  window.Telegram = {WebApp: {
    initData: "user=x", initDataUnsafe: {user: {language_code: "kk"}, start_param: new URLSearchParams(location.hash.slice(1)).get("tgWebAppStartParam") || undefined},
    colorScheme: "dark", version: "8.0", platform: "ios", isVersionAtLeast: (v) => parseFloat(v) <= 8,
    ready: rec("ready"), expand: rec("expand"), disableVerticalSwipes: rec("disableVerticalSwipes"), setHeaderColor: rec("setHeaderColor"), setBackgroundColor: rec("setBackgroundColor"),
    openLink: rec("openLink"), openTelegramLink: rec("openTelegramLink"), onEvent: (n, f) => { (on[n] = on[n] || []).push(f); }, HapticFeedback: {selectionChanged: rec("haptic")},
    BackButton: {onClick: (f) => { back = f; }, show: () => { shown = true; }, hide: () => { shown = false; }}
  }};
}
const browser = await chromium.launch();
async function open(hash, storage = {}) {
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, locale: "en-US", colorScheme: "light", serviceWorkers: "block"}), asked = [];
  await ctx.route((u) => u.hostname !== "localhost", (r) => { const u = r.request().url(); if (/telegram\.org/.test(u)) { asked.push(u); return r.fulfill({contentType: "text/javascript", body: `(${mock})()`}); } return r.abort(); });
  await ctx.addInitScript((st) => { if (sessionStorage.getItem("seeded")) return; sessionStorage.setItem("seeded", "1"); for (const [k, v] of Object.entries(st)) localStorage.setItem(k, v); }, storage);
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(HOME + (hash ? "#" + hash : "")); await p.waitForFunction(() => window.QZ && document.querySelector("#view-plan [data-city], #total .big")); // план или сразу присланный маршрут
  return {p, asked};
}
const plan = {qz_plan: JSON.stringify({tier: 2, style: "mix", cities: ["vienna", "budapest"], autoEnd: true, days: 7, people: 2, kids: [], pace: 3, start: "2030-05-10"})};

{ // обычный браузер
  const {p, asked} = await open("");
  check("в обычном браузере библиотека Telegram не загружается", !asked.length && (await p.evaluate(() => !window.Telegram)), asked.join());
}
{ // запуск: язык, тема, шапка
  const {p, asked} = await open(LAUNCH);
  const r = await p.evaluate(() => ({calls: __tg.calls.map((c) => c[0]), lang: QZ.S.lang, html: document.documentElement.lang, theme: document.documentElement.dataset.theme, head: __tg.last("setHeaderColor"), back: __tg.shown(), inst: !!document.querySelector("#install .install")}));
  check("в Telegram: библиотека загружена один раз, приложение раскрыто на весь экран, свайп вниз его не закрывает", asked.length === 1 && ["ready", "expand", "disableVerticalSwipes"].every((x) => r.calls.includes(x)), r.calls.join());
  check("язык — из профиля Telegram, тема — из Telegram, шапка того же цвета", r.lang === "kk" && r.html === "kk" && r.theme === "dark" && r.head === "#071A30", JSON.stringify(r));
  check("на первом экране кнопки «Назад» нет, установка на телефон не предлагается", !r.back && !r.inst);
  await p.evaluate(() => { window.Telegram.WebApp.colorScheme = "light"; __tg.emit("themeChanged"); });
  check("в Telegram сменили тему — приложение тоже", (await p.evaluate(() => document.documentElement.dataset.theme + __tg.last("setHeaderColor"))) === "light#F4EFE7");
  await p.click("#themeBtn"); await p.evaluate(() => __tg.emit("themeChanged"));
  check("тему выбрали сами — Telegram её не меняет", (await p.evaluate(() => document.documentElement.dataset.theme)) === "dark");
}
{ // «Назад» в шапке Telegram
  const {p} = await open(LAUNCH, plan), at = () => p.evaluate(() => [QZ.S.view, !document.querySelector("#modalBackdrop").classList.contains("hidden"), __tg.shown()].join());
  const press = async () => { await p.evaluate(() => __tg.press()); await p.waitForTimeout(120); return at(); };
  await p.click("#go"); const a = await at(); await p.click("#bnav [data-more]"); const b = await at();
  const c = await press(), d = await press();
  check("«Назад» в шапке: закрывает окно, потом возвращает на план и исчезает", [a, b, c, d].join(" ") === "result,false,true result,true,true result,false,true plan,false,false", [a, b, c, d].join(" "));
}
{ // ссылки, пересылка, PDF
  const {p} = await open(LAUNCH, plan); await p.click("#go"); const url = p.url();
  await p.click("#barWa"); check("план по ссылке: сначала окно проверки дат, WhatsApp ещё не открыт", (await p.locator("[data-ask-go]").count()) === 1 && !(await p.evaluate(() => __tg.last("openLink")))); await p.click('[data-ask-d="1"]'); await p.click("[data-ask-go]"); await p.waitForTimeout(150); const wa = await p.evaluate(() => __tg.last("openLink"));
  check("WhatsApp открывается через Telegram, с текстом заявки", /^https:\/\/wa\.me\/77719895607\?text=.+trip/.test(wa || ""), wa);
  await p.evaluate(() => document.querySelector("#plan details.day .route-open, #plan a[href*='google.com/maps']").click());
  check("карта открывается через Telegram", /google\.[a-z]+\/maps/.test((await p.evaluate(() => __tg.last("openLink"))) || ""));
  await p.evaluate(() => document.querySelector("[data-share-link]").click()); const sh = await p.evaluate(() => __tg.last("openTelegramLink"));
  const q = new URL(sh || "https://x/"); check("«Поделиться» открывает окно пересылки Telegram со ссылкой на маршрут", q.href.startsWith("https://t.me/share/url?") && /#trip=2x-/.test(q.searchParams.get("url") || "") && (q.searchParams.get("text") || "").length > 40, sh);
  await p.evaluate(() => document.querySelector("[data-book-pdf]").click()); await p.waitForTimeout(100); const bk = await p.evaluate(() => __tg.last("openLink"));
  check("книжка PDF: где Telegram не умеет сохранять файлы, тот же план открывается в браузере", /#trip=2x-.+&book=1$/.test(bk || ""), bk);
  await p.evaluate(() => document.querySelector("#shareCard [data-cal-ics]").click()); await p.waitForTimeout(100); const ic = await p.evaluate(() => __tg.last("openLink"));
  check("напоминания в календарь: из Telegram тот же план открывается в браузере", /#trip=2x-.+&ics=1$/.test(ic || ""), ic);
  await p.evaluate(() => { document.querySelector('#bnav [data-view="visa"]').click(); }); await p.evaluate(() => { navigator.clipboard && (navigator.clipboard.writeText = async (s) => { window.__copied = s; }); document.querySelector("[data-visa-tg]").click(); }); await p.waitForTimeout(150);
  check("чат с менеджером открывается в самом Telegram", (await p.evaluate(() => __tg.last("openTelegramLink"))) === "https://t.me/Kazhykeldi", await p.evaluate(() => __tg.last("openTelegramLink")));
  await p.evaluate(() => { document.querySelector('#bnav [data-view="trip"]').click(); });
  const tel = await p.evaluate(() => { let free = null; addEventListener("click", (e) => { free = !e.defaultPrevented; e.preventDefault(); }, {once: true}); document.querySelector('a[href="tel:112"]').click(); return free; });
  check("звонок 112 — обычная ссылка телефона, Telegram её не перехватывает", tel === true);
  check("само мини-приложение никуда не ушло", p.url() === url);
}
{ // запуск по коду маршрута: t.me/<бот>/<app>?startapp=<код>
  const {p} = await open(LAUNCH + "&tgWebAppStartParam=2x-paro-d7-p2-20300601"), now = () => p.evaluate(() => [QZ.S.cities.join("+"), QZ.S.view, QZ.S.days].join());
  const a = await now(); await p.click("#back"); await p.click('[data-days="10"]'); await p.reload(); await p.waitForFunction(() => window.QZ); const b = await now();
  check("startapp открывает присланный маршрут", a === "paris+rome,result,7", a);
  check("после перезагрузки код не применяется второй раз: изменения клиента на месте", /,10$/.test(b), b);
  await p.evaluate(() => sessionStorage.removeItem("qz_startapp")); await p.reload(); await p.waitForFunction(() => window.QZ); const c = await now();
  check("то же, если телефон очистил память вкладки", /,10$/.test(c), c);
}
check("нет ошибок JavaScript", !errors.length, errors.join(" | "));
await browser.close(); server.close();
console.log(fails ? `\nпровалено: ${fails}` : "\nвсё в порядке"); process.exit(fails ? 1 : 0);
