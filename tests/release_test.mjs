// Верный и честный план (2026-12-23): консульство при равенстве дней, закрытые места, сохранение, закончившиеся поездки, конфиденциальность.
// Запуск из папки проекта: node tests/release_test.mjs   (сеть закрыта, сервер поднимает сам)
import pw from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const {chromium} = pw;
const FILE = process.env.QZ_FILE ? new URL(process.env.QZ_FILE) : path.join(process.cwd(), "index.html"), HTML = fs.readFileSync(FILE);
const server = http.createServer((q, r) => { r.writeHead(200, {"content-type": "text/html; charset=utf-8"}); r.end(HTML); }); await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const HOME = `http://localhost:${server.address().port}/`, browser = await chromium.launch(), errors = []; let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log(`${ok ? "OK  " : "FAIL"} ${name}${extra ? " — " + String(extra).slice(0, 380) : ""}`); };
async function open(hash = "", lang = "ru", ctx, w = 390) {
  const c = ctx || await browser.newContext({viewport: {width: w, height: 844}, serviceWorkers: "block"}); if (!ctx) { await c.route((u) => u.hostname !== "localhost", (r) => r.abort()); await c.addInitScript((l) => { if (!localStorage.getItem("qz_lang")) localStorage.setItem("qz_lang", JSON.stringify(l)); }, lang); }
  const p = await c.newPage(); p.setDefaultTimeout(6000); p.on("pageerror", (e) => errors.push(e.message)); await p.goto(HOME + hash); await p.waitForFunction(() => window.QZ); return p;
}
const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }, key = (n) => iso(n).replace(/-/g, "");
{ // 1. консульство
  const p = await open(`#trip=2x-viropa-d14-p1-${key(60)}-o`), one = await p.evaluate(() => ({card: document.querySelector("#visaCard .v-main").innerText.replace(/\s+/g, " "), msg: QZ.visaMessage(), it: QZ.itineraryText()}));
  check("Вена 4, Рим 5, Париж 5: Италия или Франция, не Австрия — на экране, менеджеру и в плане для консульства", /Италия или Франция/.test(one.card) && !/Австрия/.test(one.card) && /Италия или Франция \(дней поровну\)/.test(one.msg) && /Main destination: Italy \/ France \(equal stay/.test(one.it) && !/first entry/.test(one.it), one.card);
  const r = await p.evaluate(() => { const ids = Object.keys(CITIES), out = {n: 0, bad: [], tie: 0}; const pick = (n, s, a, f) => { if (a.length === n) return f(a); for (let i = s; i < ids.length; i++) pick(n, i + 1, [...a, ids[i]], f); };
    for (const k of [1, 2, 3, 4]) for (const d of [5, 7, 10, 14]) pick(k, 0, [], (c) => { for (const st of c) { Object.assign(S, {cities: [st, ...c.filter((x) => x !== st)], startCity: null, days: d, manual: false, autoEnd: true}); const v = QZ.visaTrip(), max = Math.max(...v.list.map((x) => x.days)); out.n++; out.tie += v.tie; const top = v.top || [v.main]; if (top.some((x) => x.days !== max) || (v.top && top.length !== v.list.filter((x) => x.days === max).length) || !top.includes(v.main)) out.bad.push(c.join()); } });
    return out; });
  check("все наборы из 1–4 городов: названы только страны с наибольшим числом дней", !r.bad.length && r.n > 15000 && r.tie > 1000, `поездок ${r.n}, с равенством ${r.tie}, ошибок ${r.bad.length} ${r.bad.slice(0, 3)}`); await p.context().close();
}
{ // три страны поровну: названия не выходят за карточку
  const out = []; for (const w of [320, 390, 768]) for (const l of ["kk", "ru", "en"]) { const p = await open(`#trip=2x-amviba-d3-p2-${key(60)}`, l, null, w); const r = await p.evaluate(() => { const o = []; for (const v of ["result", "visa"]) { QZ.S.view = v; QZ.render(); const c = document.querySelector((v === "visa" ? "#view-visa" : "#visaCard") + " .v-main"), b = c.getBoundingClientRect(); if (c.querySelectorAll(".fl").length !== 3 || [...c.querySelectorAll(".v .nw")].some((x) => x.getBoundingClientRect().right > b.right - 4)) o.push(v); } return o; }); if (r.length) out.push(`${w} ${l}: ${r}`); await p.context().close(); }
  check("три страны поровну: все названия внутри карточки на телефоне, планшете, трёх языках", !out.length, out.join("; "));
}
{ // 2. закрытые места
  const p = await open(), r = await p.evaluate(() => { const bad = new Set(), ghost = new Set(), empty = new Set(); let n = 0;
    for (const id of Object.keys(CITIES)) for (const days of [1, 2, 3, 5, 7, 10]) for (const pace of [2, 3, 4]) for (const style of ["classic", "modern", "mix"]) for (let w = 0; w < 53; w++) { Object.assign(S, {pace, style}); const r = QZ.planCity(id, days, new Date(2027, 0, 1 + w * 7 + (days + pace) % 7), w % 2 === 0), all = r.days.flatMap((d) => dayItems(d)); n++;
      if (r.days.length !== days) empty.add(id + days); r.days.forEach((d) => { dayItems(d).forEach((k) => { const c = QZ.closureOn(k, d.date); if (c && c.level === "closed") bad.add(k); }); if (!dayItems(d).length && !d.free) empty.add(id + " пустой день"); });
      r.moved.forEach((m) => { if (m.to && !all.includes(m.to)) ghost.add(m.key + "→" + m.to); if (m.gone && all.includes(m.key)) ghost.add(m.key + " убрано, но есть"); }); if (new Set(all).size !== all.length) ghost.add(id + " место дважды"); }
    return {n, bad: [...bad], ghost: [...ghost], empty: [...empty]}; });
  check("закрытых мест в плане нет: 14 городов × длины × темп × стиль × весь год", !r.bad.length && r.n > 40000, `планов ${r.n}; ${r.bad.join(", ")}`);
  check("«Ваши даты» называет только места из плана, повторов и пустых дней нет", !r.ghost.length && !r.empty.length, [...r.ghost, ...r.empty].slice(0, 6).join("; "));
  const q = await p.evaluate(() => { const o = []; for (const [c, st, d] of [["lugano", "2030-01-10", 5], ["lauterbrunnen", "2030-01-10", 7], ["paris", "2030-01-10", 14]]) { Object.assign(S, {lang: "en", cities: [c], days: d, start: st, pace: 3, style: c === "paris" ? "classic" : "mix", people: 2}); const v = QZ.visaTrip(), pl = QZ.planTrip(v.route, v.per, v.start); QZ.S.view = "result"; QZ.render(); o.push({it: /Monte San Salvatore|Tr.mmelbach|Giverny/.test(QZ.itineraryText()), shown: document.querySelector("#datesCard").innerText, gone: pl.moved.filter((m) => m.gone).length}); } return o; });
  check("зимой Сан-Сальваторе, Трюммельбах и Живерни не попадают в план для консульства, а клиенту сказано почему", q.every((x) => !x.it) && q.some((x) => x.gone && /left it out of the plan/.test(x.shown)), JSON.stringify(q.map((x) => [x.it, x.gone]))); await p.context().close();
}
{ // 3. сохранение
  const p = await open(`#trip=2x-vipr-d7-p1-${key(60)}`); await p.evaluate(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === "qz_trips") throw new DOMException("full", "QuotaExceededError"); return o.call(this, k, v); }; });
  await p.click("[data-save-trip]"); const r = await p.evaluate(() => ({toast: document.querySelector("#toast").textContent, n: QZ.S.trips.length, btn: document.querySelector("[data-save-trip]").textContent}));
  check("память заполнена: честно говорим, что не сохранилось", /не сохранилось/.test(r.toast) && r.n === 0 && !/Сохранено/.test(r.btn), JSON.stringify(r)); await p.context().close();
  const a = await open(`#trip=2x-vipr-d7-p1-${key(60)}`), b = await open(`#trip=2x-pa-d5-p2-${key(70)}`, "ru", a.context()); await a.click("[data-save-trip]"); await b.click("[data-save-trip]"); await a.waitForTimeout(150);
  const t = await a.evaluate(() => [JSON.parse(localStorage.getItem("qz_trips")).map((x) => x.code), QZ.S.trips.length]); check("две вкладки: обе поездки на месте", t[0].some((x) => /vipr/.test(x)) && t[0].some((x) => /-pa-/.test(x)) && t[1] === t[0].length, JSON.stringify(t)); await a.context().close();
}
{ // 4. даты
  const p = await open(`#trip=2x-vi-d5-p1-${key(-40)}`), sh = () => p.evaluate(() => document.querySelector("#total").innerText), t1 = await sh(); check("закончившаяся поездка: сказано, что даты новые", /Эта поездка закончилась/.test(t1), t1.match(/Эта поездка[^\n]*/)?.[0]);
  await p.evaluate((d) => { QZ.S.start = d; QZ.render(); }, iso(90)); check("выбрали свою дату — предупреждение ушло", !/Эта поездка закончилась/.test(await sh())); await p.context().close();
  const q = await open(`#trip=2x-vi-d5-p1-${key(50)}`); check("у будущей и идущей поездки предупреждения нет", !/закончилась/.test(await q.evaluate(() => document.querySelector("#total").innerText)) && !(await q.evaluate((c) => { location.hash = "trip=" + c; return new Promise((r) => setTimeout(() => r(/закончилась/.test(document.querySelector("#total").innerText)), 200)); }, `2x-vi-d5-p1-${key(-2)}`)));
  const pass = await q.evaluate(() => { const y = new Date().getFullYear(); QZ.S.passport = {expires: `${y + 5}-01-01`, issued: `${y + 1}-12-31`}; QZ.S.view = "visa"; QZ.render(); return document.querySelector("#view-visa").innerText; }); check("дата выдачи паспорта в будущем — ошибка, а не «всё хорошо»", /Дата выдачи ещё не наступила/.test(pass) && !/Паспорт выдан меньше/.test(pass)); await q.context().close();
  const o = await open(`#trip=2x-ro-d7-p1-${key(-3)}`); const ics = await o.evaluate(() => { const t = new Date(); t.setHours(0, 0, 0, 0); const v = QZ.visaTrip(), days = QZ.planTrip(v.route, v.per, v.start).days.filter((d) => d.date <= t).flatMap((d) => dayItems(d.day)); return QZ.calEvents().some((e) => days.some((k) => k === "Vatican Museums" && /Ватикан/.test(e.desc))); }); check("календарь в поездке не напоминает о местах, где уже были", !ics); await o.context().close();
}
{ // 5. конфиденциальность
  for (const [lang, w] of [["kk", 390], ["ru", 390], ["en", 1280]]) { const p = await open("", lang, null, w); await p.click(w < 900 ? "#bnav [data-more]" : "#setBtn"); await p.click("#modalSheet [data-privacy]"); const r = await p.evaluate(() => { const b = document.querySelector("#modalSheet"); return {t: b.innerText, li: b.querySelectorAll("li").length, over: b.scrollWidth - b.clientWidth}; });
    check(`${lang}, ${w} px: «Конфиденциальность» открывается, всё переведено`, r.li === 9 && r.over <= 0 && !/undefined|\{/.test(r.t) && ["WhatsApp", "Telegram", "Google Maps", "Google Translate", "GitHub", "open.er-api.com", "Google Fonts", "Wikimedia"].every((x) => r.t.includes(x)) && (lang !== "en" || !/[А-Яа-я]/.test(r.t)), r.t.slice(0, 90).replace(/\n/g, " ")); await p.context().close(); }
  // обходим экраны и смотрим, куда приложение обращается само: каждый адрес должен быть описан в «Конфиденциальности»
  const p = await open(`#trip=2x-vi-d5-p1-${key(50)}`), hosts = new Set(); p.on("request", (r) => { if (/^https/.test(r.url())) hosts.add(new URL(r.url()).hostname); }); await p.reload(); await p.waitForFunction(() => window.QZ);
  for (const v of ["plan", "result", "visa", "trip", "guide", "check", "phrases"]) { await p.evaluate((v) => { QZ.S.view = v; QZ.render(); }, v); await p.waitForTimeout(80); } await p.click("[data-say]"); await p.evaluate(() => QZ.openStoryStudio({type: "city", id: "vienna"})); await p.waitForTimeout(500);
  const extra = [...hosts].filter((h) => !/^(open\.er-api\.com|fonts\.(googleapis|gstatic)\.com|translate\.google\.com|upload\.wikimedia\.org|telegram\.org)$/.test(h));
  check("приложение само обращается только к адресам из «Конфиденциальности»", !extra.length && hosts.has("open.er-api.com"), [...hosts].join()); await p.evaluate(() => { document.querySelector("#modalSheet .modal-close").click(); QZ.S.view = "result"; QZ.render(); });
  check("источник курса указан, как требует сервис", await p.evaluate(() => !!document.querySelector('#credits a[href="https://www.exchangerate-api.com"]'))); await p.context().close();
}
check("нет ошибок JavaScript", !errors.length, errors.join(" | ")); await browser.close(); server.close();
console.log(fails ? `\nпровалено: ${fails}` : "\nвсё в порядке"); process.exit(fails ? 1 : 0);
