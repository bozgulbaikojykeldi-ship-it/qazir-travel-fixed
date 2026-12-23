// Раздел «Намаз» — по желанию (решение владельца 2026-12-23): скрыт, пока клиент сам его не включит. Переключатель на телефоне — в «Ещё»,
// на широком экране — в настройках. Выбор хранится только на устройстве и никому не отправляется.
// Запуск из папки проекта: node tests/prayer_test.mjs   (сеть закрыта, сервер поднимает сам)
import pw from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const {chromium} = pw;
const HTML = fs.readFileSync(process.env.QZ_FILE ? new URL(process.env.QZ_FILE) : path.join(process.cwd(), "index.html"));
const server = http.createServer((q, r) => { const ok = q.url.split("?")[0] === "/"; r.writeHead(ok ? 200 : 404, {"content-type": "text/html; charset=utf-8"}); r.end(ok ? HTML : ""); });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); const HOME = `http://localhost:${server.address().port}/`;
let fails = 0; const errors = [], browser = await chromium.launch();
const check = (name, ok, extra) => { if (!ok) fails++; console.log(`${ok ? "OK  " : "FAIL"} ${name}${extra ? " — " + String(extra).slice(0, 350) : ""}`); };
const PLAN = {qz_plan: JSON.stringify({tier: 2, style: "mix", cities: ["vienna", "paris"], autoEnd: true, days: 7, people: 2, kids: [], pace: 3, start: "2030-05-10"})};
async function open(width = 390, storage = {}) {
  const ctx = await browser.newContext({viewport: {width, height: 844}, serviceWorkers: "block"}); await ctx.route((u) => u.hostname !== "localhost", (r) => r.abort());
  await ctx.addInitScript((st) => { if (localStorage.getItem("__seed")) return; localStorage.setItem("__seed", "1"); for (const [k, v] of Object.entries(st)) localStorage.setItem(k, v); }, {qz_lang: '"ru"', ...storage});
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.on("pageerror", (e) => errors.push(e.message)); await p.goto(HOME); await p.waitForFunction(() => window.QZ); return p;
}
const state = (p) => p.evaluate(() => ({tab: document.querySelectorAll('#tabs [data-view="prayer"]').length, item: document.querySelectorAll('.more-list [data-view="prayer"]').length, sw: (document.querySelector("[data-prayer-toggle][role=switch]") || {getAttribute: () => null}).getAttribute("aria-checked"), open: !document.querySelector("#modalBackdrop").classList.contains("hidden"), view: QZ.S.view, saved: localStorage.getItem("qz_prayer")}));

{ // по умолчанию
  const p = await open(390, PLAN); await p.click("#bnav [data-more]"); const a = await state(p); await p.keyboard.press("Escape");
  const seen = []; for (const lang of ["kk", "ru", "en"]) for (const v of ["plan", "result", "visa", "trip", "guide", "phrases", "check"]) { const t = await p.evaluate(([l, v]) => { QZ.S.lang = l; QZ.S.view = v; QZ.render(); document.querySelectorAll("main details").forEach((d) => { d.open = true; }); return document.querySelector("#view-" + v).innerText + document.querySelector("#tabs").innerText + document.querySelector("#bnav").innerText; }, [lang, v]); if (/намаз|құбыла|кибла|prayer|qibla/i.test(t)) seen.push(lang + "/" + v); }
  check("по умолчанию раздела нет ни в меню, ни на других экранах; в «Ещё» — выключенный переключатель", !a.tab && !a.item && a.sw === "false" && a.saved === null && !seen.length, JSON.stringify(a) + " " + seen.join());
}
{ // телефон: включили, открыли, перезагрузили, скрыли
  const p = await open(390, PLAN); await p.click("#bnav [data-more]"); await p.click("[data-prayer-toggle]"); const on = await state(p);
  const focus = await p.evaluate(() => document.activeElement.hasAttribute("data-prayer-toggle")), toast = await p.textContent("#toast");
  check("включили в «Ещё»: раздел появился в том же окне, фокус на переключателе, сообщение новую строку не закрывает", on.item === 1 && on.sw === "true" && on.open && on.saved === "true" && focus && !toast, JSON.stringify(on) + " " + toast);
  await p.click('.more-list [data-view="prayer"]'); await p.waitForSelector("#view-prayer .pr-hide"); const text = await p.textContent("#view-prayer"); await p.reload(); await p.waitForFunction(() => window.QZ); const after = await state(p);
  check("раздел открывается и остаётся после перезагрузки", /Время намаза/.test(text) && after.view === "prayer" && after.saved === "true", JSON.stringify(after));
  await p.click(".pr-hide [data-prayer-toggle]"); await p.waitForTimeout(80); const off = await state(p), msg = await p.textContent("#toast"); await p.goBack().catch(() => {}); await p.waitForTimeout(150); const back = await state(p);
  check("«Скрыть раздел»: возвращает на план, подсказывает, где включить; «Назад» скрытый раздел не открывает", off.view === "plan" && off.saved === "false" && /Ещё/.test(msg) && back.view !== "prayer", JSON.stringify([off, back]) + " " + msg);
  await p.reload(); await p.waitForFunction(() => window.QZ); check("выключен — остаётся выключенным", (await state(p)).saved === "false" && (await state(p)).view !== "prayer");
}
{ // компьютер: настройки в шапке; вкладка помещается
  const p = await open(1440, PLAN); await p.click("#setBtn"); const a = await state(p); await p.click("[data-prayer-toggle]"); const b = await state(p), said = await p.textContent("#toast"); await p.keyboard.press("Escape"); await p.click('#tabs [data-view="prayer"]'); const c = await state(p);
  check("на компьютере: кнопка настроек → переключатель → вкладка появляется и открывается", !a.tab && a.sw === "false" && b.tab === 1 && b.open && c.view === "prayer" && !c.open && /добавлен/.test(said), JSON.stringify([a, b, c]));
  const out = []; for (const w of [960, 1023, 1024, 1100, 1179, 1180, 1240, 1300, 1440]) { await p.setViewportSize({width: w, height: 800}); for (const l of ["kk", "ru", "en"]) { const r = await p.evaluate((l) => { QZ.S.lang = l; QZ.render(); const x = [...document.querySelectorAll(".top>.wrap > *, #tabs button, .top-r > *")].map((e) => e.getBoundingClientRect()).filter((r) => r.width), tabs = document.querySelector("#tabs").getBoundingClientRect(), right = document.querySelector(".top-r").getBoundingClientRect(); return [document.documentElement.scrollWidth - innerWidth, Math.round(right.left - tabs.right), Math.round(innerWidth - Math.max(...x.map((r) => r.right)))]; }, l); if (r[0] > 0 || r[1] < 0 || r[2] < 0) out.push(`${w} ${l}: ${r}`); } }
  check("шапка с семью вкладками и настройками помещается от 960 px на трёх языках", !out.length, out.join("; "));
}
{ // обновление и личное
  const p = await open(390, PLAN); await p.evaluate(() => { history.replaceState({qz: 1, view: "prayer", modal: false, depth: 1, y: 0}, ""); }); await p.reload(); await p.waitForFunction(() => window.QZ); const a = await state(p);
  check("кто обновился, стоя на «Намазе», — раздел у него остаётся", a.view === "prayer" && a.saved === "true", JSON.stringify(a));
  const leak = await p.evaluate(() => [QZ.shareUrl(), QZ.tripMessage(), QZ.visaMessage(), QZ.itineraryText(), QZ.icsText()].join("\n")); check("в ссылку, сообщения и календарь выбор не попадает", !/намаз|prayer|қ?ибла|мечет/i.test(leak));
}
check("нет ошибок JavaScript", !errors.length, errors.join(" | ")); await browser.close(); server.close();
console.log(fails ? `\nпровалено: ${fails}` : "\nвсё в порядке"); process.exit(fails ? 1 : 0);
