// Готовые поездки (2026-12-26): правила подбора, карточки, свой план не теряется, ссылки для Instagram, авторы фото.
// Запуск из папки проекта: node tests/ready_test.mjs   (сеть закрыта, сервер поднимает сам)
import pw from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const {chromium} = pw;
const FILE = process.env.QZ_FILE ? new URL(process.env.QZ_FILE) : path.join(process.cwd(), "index.html"), HTML = fs.readFileSync(FILE);
const server = http.createServer((q, r) => { r.writeHead(200, {"content-type": "text/html; charset=utf-8"}); r.end(HTML); }); await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const HOME = `http://localhost:${server.address().port}/`, browser = await chromium.launch(), errors = []; let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log(`${ok ? "OK  " : "FAIL"} ${name}${extra ? " — " + String(extra).slice(0, 420) : ""}`); };
async function open(hash = "", lang = "ru", {w = 390, ls = {}} = {}) {
  const c = await browser.newContext({viewport: {width: w, height: 844}, serviceWorkers: "block"}); await c.route((u) => u.hostname !== "localhost", (r) => r.abort());
  await c.addInitScript(([l, ls]) => { if (!localStorage.getItem("qz_lang")) { localStorage.setItem("qz_lang", JSON.stringify(l)); Object.entries(ls).forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v))); } }, [lang, ls]);
  const p = await c.newPage(); p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(e.message)); await p.goto(HOME + hash); await p.waitForFunction(() => window.QZ); return p;
}
const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }, key = (n) => iso(n).replace(/-/g, "");
const state = (p) => p.evaluate(() => ({c: QZ.S.cities.join(), d: QZ.S.days, s: QZ.S.start, v: QZ.S.view, k: QZ.S.known.d, n: QZ.S.people, t: QZ.S.trips.map((x) => x.code + (x.auto ? "*" : ""))}));

const tests = [
  async () => { // правила подбора: каждый день года, все готовые поездки
    const p = await open(), r = await p.evaluate(() => {
      const bad = [], tiles = new Set(Object.values(CITIES).map((c) => c.photoKey)); let n = 0; for (const [id, x] of Object.entries(QZ.READY)) {
        if (tiles.has(x.ph) || !PHOTOS[x.ph]) bad.push(id + ": фото"); if (!/^[a-z]+$/.test(id) || !["kk", "ru", "en"].every((l) => x.t[l])) bad.push(id + ": id или название");
        for (let i = 0; i < 365; i++) { const d = new Date(2027, 0, 1 + i, 12), st = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; Object.assign(QZ.S, {cities: x.cities.slice(), days: x.days, outs: x.outs || [], start: st, startCity: null, endCity: null, autoEnd: true, manual: false}); const v = QZ.visaTrip(); n++;
          if ((x.outs || []).some((w) => !QZ.planTrip(v.route, v.per, v.start).days.some((q) => q.day.trip && q.day.trip.w === w))) bad.push(`${id} ${st}: поездка не попала в план`); if (v.tie) bad.push(`${id}: дней поровну`); if (v.route.fareUnknown) bad.push(`${id}: нет цены дороги`); const pl = QZ.planTrip(v.route, v.per, v.start).days; if (pl.length !== x.days) bad.push(`${id} ${st}: дней ${pl.length}`); pl.forEach((q, j) => { if (!(q.day.spots && q.day.spots.length) && !q.day.trip) bad.push(`${id} ${st}: день ${j + 1} пустой`); }); }
      } return {n, k: Object.keys(QZ.READY).length, bad: [...new Set(bad)]}; });
    check("все поездки на каждый день года: одно консульство, нет пустых дней, цена дороги известна", r.k === 12 && r.n === 4380 && !r.bad.length, `${r.n} планов ${r.bad.slice(0, 5).join("; ")}`);
  },
  async () => { // карточка = план
    for (const [l, w] of [["kk", 390], ["ru", 390], ["en", 1280]]) { const p = await open("", l, {w}), ids = await p.evaluate(() => Object.keys(QZ.READY)), out = [];
      for (const id of ids) { const c = await p.evaluate((id) => { const b = document.querySelector(`[data-ready="${id}"]`); return {price: b.querySelector(".rd-p").textContent, days: b.querySelector(".rd-d").textContent, cons: b.querySelector(".rd-v").textContent.split(": ")[1], bad: /undefined|null|NaN/.test(b.textContent)}; }, id); await p.click(`[data-ready="${id}"]`);
        const q = await p.evaluate(() => ({view: QZ.S.view, text: document.querySelector("#total").innerText, visa: document.querySelector("#visaCard .v-main .v").innerText.trim(), days: QZ.S.days})); const norm = (x) => x.replace(/\s/g, " "); if (c.bad || q.view !== "result" || !norm(q.text).includes(norm(c.price)) || q.visa !== c.cons || !c.days.startsWith(String(q.days))) out.push(`${id}: ${c.price} / ${c.cons} / ${q.visa}`); await p.click("#back"); }
      check(`${l}: на карточке те же дни, цена и консульство, что в плане`, ids.length === 12 && !out.length, out.join("; ")); check(`${l}: перебор готовых поездок не засоряет «Мои поездки»`, (await state(p)).t.length === 0); }
  },
  async () => { // настройки клиента
    const p = await open(); const price = () => p.locator('[data-ready="paris"] .rd-p').textContent(), a = await price(); await p.click('[data-tier="0"]'); const b = await price(); check("цена на карточках — по бюджету клиента", a !== b, `${a} → ${b}`);
    await p.fill("#start", iso(90)); await p.click('[data-ppl="a:1"]'); await p.click('[data-ready="paris"]'); const s = await state(p); check("дата, люди и бюджет клиента остаются", s.s === iso(90) && s.n === 2 && s.k === 1 && (await p.evaluate(() => QZ.S.tier)) === 0, JSON.stringify(s));
  },
  async () => { // свой план
    const p = await open(); await p.click('[data-city="vienna"]'); await p.click('[data-city="milan"]'); await p.click('[data-ready="italy"]'); const s = await state(p); check("свой план перед готовой поездкой сохраняется, клиенту об этом сказано", s.c === "rome,florence,venice" && s.t.length === 1 && /vimi.*\*$/.test(s.t[0]) && /Мои поездки/.test(await p.innerText("#toast")), JSON.stringify(s));
    await p.click("#back"); await p.click("[data-trip-open]"); check("и открывается обратно", (await state(p)).c === "vienna,milan"); await p.click("#back"); await p.click('[data-ready="paris"]'); check("тот же план второй раз не дублируется", (await state(p)).t.length === 1);
    await p.click("#back"); await p.click('[data-city="rome"]'); check("готовую поездку можно менять как обычную", (await state(p)).c === "paris,rome");
  },
  async () => { // идущая поездка
    const p = await open("", "ru", {ls: {qz_plan: {tier: 2, style: "mix", cities: ["vienna"], autoEnd: true, days: 7, people: 1, kids: [], pace: 3, start: iso(-2), known: {d: 1, p: 1}}}}); await p.click('[data-ready="paris"]'); const s = await state(p); check("клиент уже в поездке: готовая не начинается в прошлом", s.s === iso(60) && s.k === 0 && s.t.length === 1, JSON.stringify(s));
  },
  async () => { // ссылки
    const a = await open("?s=ig#trip=italy"), s = await state(a); check("ссылка для Instagram открывает поездку сразу", s.v === "result" && s.c === "rome,florence,venice" && s.s === iso(60) && !/trip=|s=ig/.test(a.url()), a.url());
    check("текст — про готовую поездку, а не «вам прислали»", /Готовая поездка открыта/.test(await a.innerText("#toast"))); check("код помнит Instagram", /-IG-/.test(await a.evaluate(() => QZ.refCode("R")))); await a.click("#barWa"); check("перед отправкой спрашиваем даты", (await a.locator("#modalSheet .ask").count()) === 1);
    check("дата по ссылке к празднику", (await state(await open(`#trip=capitals-${key(85)}`))).s === iso(85)); const old = await open(`#trip=capitals-${key(-85)}`), o = await state(old); check("старый пост: новая дата, без «поездка закончилась»", o.s === iso(60) && (await old.locator("#total .warn").count()) === 0, o.s);
    for (const x of ["nosuch", "constructor", "italy-20271399", "ITALY"]) { const p = await open("#trip=" + x), q = await state(p); check(`ссылка ${x}`, /^italy/i.test(x) ? q.c.startsWith("rome") && q.s === iso(60) : q.v === "plan" && !q.c, JSON.stringify(q)); }
    await a.keyboard.press("Escape"); await a.evaluate(() => { location.hash = "trip=barcelona"; }); await a.waitForTimeout(200); check("ссылка в уже открытом приложении", (await state(a)).c === "barcelona");
    const own = await open("", "ru", {ls: {qz_plan: {tier: 2, style: "mix", cities: ["vienna", "prague"], autoEnd: true, days: 7, people: 1, kids: [], pace: 3, start: iso(50)}}}); await own.evaluate(() => { location.hash = "trip=paris"; }); await own.waitForTimeout(200); check("ссылка не стирает план клиента", (await state(own)).t.length === 1);
    check("обычные ссылки работают как раньше", (await state(await open(`#trip=2x-viro-d9-p2-${key(70)}`))).c === "vienna,rome");
  },
  async () => { // раскладка
    const out = []; for (const w of [320, 390, 768, 960, 1440]) for (const l of ["kk", "ru", "en"]) { const p = await open("", l, {w}), r = await p.evaluate(() => { const row = document.querySelector("#readyRow"), cards = [...row.children], o = []; if (document.documentElement.scrollWidth > innerWidth) o.push("страница шире экрана"); if (cards.some((c) => [...c.querySelectorAll(".rd-t,.rd-c,.rd-v,.rd-p")].some((x) => x.scrollWidth > x.clientWidth + 1 || x.getBoundingClientRect().right > c.getBoundingClientRect().right))) o.push("текст не влез"); if (innerWidth < 960 && !(row.scrollWidth > row.clientWidth)) o.push("ряд не листается"); if (innerWidth >= 960 && row.scrollWidth > row.clientWidth + 1) o.push("сетка шире"); return o; }); if (r.length) out.push(`${w} ${l}: ${r}`); await p.context().close(); }
    check("карточки: 5 ширин, 3 языка", !out.length, out.join("; "));
    const p = await open(); const cr = await p.evaluate(() => { const want = new Set([...Object.values(QZ.READY).map((r) => r.ph), ...Object.values(CITIES).map((c) => c.photoKey)]); return {want: want.size, got: document.querySelectorAll("#planCredits .ln a").length}; }); check("у всех фото первого экрана указан автор", cr.got === cr.want && cr.want >= 26, JSON.stringify(cr));
    await p.focus('[data-ready="alps"]'); await p.keyboard.press("Enter"); check("открывается с клавиатуры", (await state(p)).c === "lauterbrunnen,como,milan");
    const rows = await p.evaluate(() => [...document.querySelectorAll(".tot-meta li")].map((li) => { const i = li.querySelector(".ic").getBoundingClientRect(), x = li.lastElementChild.getBoundingClientRect(); return Math.abs((i.top + i.height / 2) - (x.top + x.height / 2)); })); check("значки дат и людей стоят вровень с текстом", rows.slice(1).every((x) => x < 3), rows.map(Math.round).join());
  }
];
await Promise.all(tests.map((f, i) => f().catch((e) => check(`часть ${i + 1}`, false, e.message))));
check("нет ошибок JavaScript", !errors.length, errors.join("; "));
await browser.close(); server.close(); console.log(fails ? `не прошло: ${fails}` : "всё в порядке"); process.exit(fails ? 1 : 0);
