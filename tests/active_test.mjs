// «Очень активно» и поездки за город (2026-12-26): до 8 мест в день рядом друг с другом, снаружи; клиент сам выбирает Мон-Сен-Мишель, Этрета и другие.
// Запуск из папки проекта: node tests/active_test.mjs   (сеть закрыта, сервер поднимает сам)
import pw from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const {chromium} = pw;
const FILE = process.env.QZ_FILE ? new URL(process.env.QZ_FILE) : path.join(process.cwd(), "index.html"), HTML = fs.readFileSync(FILE);
const server = http.createServer((q, r) => { r.writeHead(200, {"content-type": "text/html; charset=utf-8"}); r.end(HTML); }); await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const HOME = `http://localhost:${server.address().port}/`, browser = await chromium.launch(), errors = []; let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log(`${ok ? "OK  " : "FAIL"} ${name}${extra ? " — " + String(extra).slice(0, 460) : ""}`); };
async function open(hash = "", lang = "ru", {w = 390} = {}) {
  const c = await browser.newContext({viewport: {width: w, height: 844}, serviceWorkers: "block"}); await c.route((u) => u.hostname !== "localhost", (r) => r.abort());
  await c.addInitScript((l) => { if (!localStorage.getItem("qz_lang")) localStorage.setItem("qz_lang", JSON.stringify(l)); }, lang);
  await c.addInitScript(() => { window.plan = (cities, days, o = {}) => { Object.assign(QZ.S, {cities, days, start: "2027-04-12", startCity: null, endCity: null, autoEnd: true, manual: false, people: 1, kids: [], tier: 2, pace: 8, style: "mix", outs: []}, o); const v = QZ.visaTrip(); return QZ.planTrip(v.route, v.per, v.start); }; window.hours = (g) => g.reduce((a, x) => a + x.h, 0) + QZ.pathCost(g, QZ.hop); });
  const p = await c.newPage(); p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(e.message)); await p.goto(HOME + hash); await p.waitForFunction(() => window.QZ);
  return p;
}
const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }, key = (n) => iso(n).replace(/-/g, "");

const tests = [
  async () => { // правила быстрых дней: все города, 1–8 дней, все стили, четыре времени года
    const p = await open(), r = await p.evaluate(() => {
      const bad = []; let n = 0; for (const id of Object.keys(CITIES)) for (let d = 1; d <= 8; d++) for (const style of ["mix", "classic", "modern"]) for (const start of ["2027-01-18", "2027-04-12", "2027-08-02", "2027-12-20"]) {
        const days = plan([id], Math.max(d, 1), {style, start}).days, used = new Set(); n++; if (days.length !== d) bad.push(`${id} ${d}: дней ${days.length}`);
        days.forEach((x, i) => { const g = x.day.spots; if (!g) return; const h = hours(g), first = i === 0; if (!g.length) bad.push(`${id} ${d} пустой день`); if (g.length > (first ? 5 : 8)) bad.push(`${id} ${d}/${i}: мест ${g.length}`); if (h > (first ? 4.8 : 8.3)) bad.push(`${id} ${d}/${i}: ${h.toFixed(1)} ч`); g.forEach((y) => { if (used.has(y.w)) bad.push(`${id}: ${y.w} дважды`); used.add(y.w); if (y.out && (y.p !== undefined || y.h > 1.01)) bad.push(`${y.w}: билет или ${y.h} ч`); if (style === "classic" && y.tag === "m" || style === "modern" && y.tag === "c") bad.push(`${id} ${style}: ${y.w}`); }); if (first && x.day.trip) bad.push(`${id}: поездка в день прилёта`); });
      } return {n, bad: [...new Set(bad)]}; });
    check("быстрые дни: не больше 8 мест и ~8 часов, в день прилёта 5; без повторов", !r.bad.length, `${r.n} планов ${r.bad.slice(0, 6).join("; ")}`);
    const big = await p.evaluate(() => ["vienna", "rome", "paris", "prague", "barcelona", "munich", "budapest", "florence", "milan", "venice", "amsterdam"].map((id) => [id, plan([id], 2).days[1].day.spots.length])); check("в больших городах второй день — 6–8 мест", big.every(([, n]) => n >= 6), big.join(" "));
    const v = await p.evaluate(() => { const at = (w) => { const d = plan(["vienna"], 3).days; return d.findIndex((x) => (x.day.spots || []).some((s) => s.w === w)); }; return ["Austrian Parliament Building", "Vienna City Hall", "Maria-Theresien-Platz", "Hofburg", "Vienna State Opera", "Kärntner Straße", "Graben, Vienna"].map(at); }); check("Вена, 3 дня: парламент, ратуша, музеи-близнецы, Хофбург, опера, главные улицы — всё в плане; парламент, музеи и Хофбург в один день", v.every((x) => x >= 0) && v[0] === v[2] && v[0] === v[3], v.join());
    const near = await p.evaluate(() => Object.keys(CITIES).filter((id) => id !== "lauterbrunnen" && id !== "lugano" && id !== "como").map((id) => { const g = plan([id], 3).days[0].day.spots; return [id, g.length, +QZ.pathCost(g, QZ.hopKm).toFixed(1)]; })); check("в день прилёта 4–5 мест рядом: не больше 6 км", near.every(([, n, k]) => n >= 4 && k <= 6), near.join(" "));
    const c = await p.evaluate(() => { const n = (pace) => new Set(plan(["vienna"], 3, {pace}).days.flatMap((x) => (x.day.spots || []).map((y) => y.w))).size; return [n(3), n(4), n(8)]; }); check("за те же 3 дня мест больше, чем в темпе «Активно»", c[2] >= c[1] * 1.7, c.join(" / "));
  },
  async () => { // данные
    const p = await open(), r = await p.evaluate(() => {
      const bad = [], codes = Object.values(QZ.OUT_CODE), trips = Object.values(CITIES).flatMap((c) => c.trips); let n = 0;
      if (new Set(codes).size !== codes.length || codes.some((x) => !/^[a-z]{3}$/.test(x))) bad.push("коды"); trips.forEach((x) => { if (!QZ.OUT_CODE[x.w]) bad.push("нет кода: " + x.w); if (!PHOTOS[x.w]) bad.push("нет фото: " + x.w); if (x.way && !(x.note && /^https:/.test(x.src))) bad.push("нет источника: " + x.w); });
      for (const [id, list] of Object.entries(QZ.STOPS)) { const c = CITIES[id], have = new Set(c.spots.map((x) => x.w)); list.forEach((x) => { n++; const km = Math.hypot((x.ll[0] - c.center[0]) * 111, (x.ll[1] - c.center[1]) * 111 * Math.cos(c.center[0] * Math.PI / 180)); if (km > 6) bad.push(`${x.w}: ${km.toFixed(1)} км от центра`); if (have.has(x.w)) bad.push(x.w + " уже есть"); have.add(x.w); if (!["kk", "ru", "en"].every((l) => x.n[l]) || !(x.h > 0 && x.h <= 0.6) || !/^[cmb]$/.test(x.tag)) bad.push(x.w); }); }
      return {n, bad}; }); check("фото-остановки и поездки: названия на трёх языках, координаты в городе, коды, источники", r.n > 90 && !r.bad.length, `${r.n} остановок ${r.bad.join("; ")}`);
  },
  async () => { // выбор темпа на экране и ссылка
    const p = await open(); await p.click('[data-city="vienna"]'); await p.click('[data-pace="8"]'); check("кнопка «Очень активно» и пояснение", /до 8 мест/.test(await p.innerText("#paceSub")) && /до 5 мест/.test(await p.innerText("#paceSub"))); await p.fill("#start", iso(70)); await p.click("#go");
    const x = await p.evaluate(() => { document.querySelectorAll("#plan details").forEach((d) => { d.open = true; }); return {sum: document.querySelectorAll(".fast-sum").length, cover: document.querySelector(".cover").innerText, out: document.querySelectorAll("#plan .spot-item").length, meta: document.querySelector("#plan .spot-main .meta").innerText, bad: /undefined|NaN/.test(document.querySelector("#view-result").innerText)}; });
    check("в плане: сводка дня, «снаружи», сколько мест из списка", x.sum >= 3 && /Вена: \d+ из \d+ мест/.test(x.cover) && /снаружи/.test(x.meta) && x.out >= 18 && !x.bad, JSON.stringify(x));
    const code = await p.evaluate(() => QZ.tripCode()), q = await open("#trip=" + code); check("темп есть в ссылке", code.endsWith("-t8") && (await q.evaluate(() => QZ.S.pace)) === 8, code); await p.reload(); await p.waitForFunction(() => window.QZ); check("и сохраняется", (await p.evaluate(() => QZ.S.pace)) === 8);
    const cl = await p.evaluate(() => { const f = (pace) => { const pl = plan(["paris"], 4, {pace, start: "2027-04-12"}); return pl.moved.length; }; plan(["paris"], 3); const ev = QZ.calEvents().map((e) => e.desc).join(); return {m: f(8), book: /Лувр|Музей Орсе/.test(ev)}; }); check("снаружи выходной музея не мешает, билеты бронировать не напоминаем", cl.m === 0 && !cl.book, JSON.stringify(cl));
    const it = await p.evaluate(() => { plan(["vienna"], 3); return QZ.itineraryText(); }); check("план для консульства собирается", /Austrian Parliament/.test(it) && !/undefined/.test(it));
  },
  async () => { // поездки за город
    const p = await open(`#trip=2x-pa-d4-p2-${key(70)}`); await p.click("#outCard summary"); await p.click('[data-out="Mont-Saint-Michel"]'); await p.click('[data-out="Étretat"]');
    const s = () => p.evaluate(() => { const d = QZ.S.plan.days.map((x) => (x.day.trip ? x.day.trip.w : x.day.spots ? "city" : "free")); return {d, code: QZ.tripCode(), on: document.querySelectorAll('#outCard [aria-pressed="true"]').length, open: document.querySelector("#outCard details").open, text: document.querySelector("#plan").innerText}; }), a = await s();
    check("Париж, 4 дня: день в городе, Мон-Сен-Мишель, Этрета, день в городе", a.d.join() === "city,Mont-Saint-Michel,Étretat,city" && a.on === 2 && a.open, a.d.join()); await p.evaluate(() => document.querySelectorAll("#plan details").forEach((d) => { d.open = true; }));
    check("в плане честно сказано про дорогу", /в одну сторону около 4\sч/.test(await p.innerText("#plan")) && /переночевать/.test(await p.innerText("#plan")));
    const q = await open("#trip=" + a.code); check("выбор уходит в ссылке", (await q.evaluate(() => QZ.S.outs.join())) === "Mont-Saint-Michel,Étretat" && /-xpampae/.test(a.code), a.code);
    check("менеджер и консульство видят поездки", await p.evaluate(() => /-xpampae/.test(QZ.tripMessage()) && /Day trip: Mont Saint-Michel abbey/.test(QZ.itineraryText())));
    await p.click('[data-out="Étretat"]'); check("убрать — одним нажатием", (await s()).d.filter((x) => x !== "city").join() === "Mont-Saint-Michel"); await p.reload(); await p.waitForFunction(() => window.QZ); check("выбор сохраняется", (await p.evaluate(() => QZ.S.outs.join())) === "Mont-Saint-Michel");
    const one = await open(`#trip=2x-pa-d3-p1-${key(70)}-xpampae`); await one.click("#outCard summary"); check("дней не хватает — лишнее не помещаем и говорим почему", (await one.evaluate(() => QZ.S.plan.days.filter((x) => x.day.trip).length)) === 2 && (await one.locator("[data-out]:disabled").count()) === 3 && /больше дней/.test(await one.innerText("#outCard")));
    const far = await p.evaluate(() => { const bad = []; for (const id of Object.keys(CITIES)) for (const pace of [2, 3, 4, 8]) plan([id], 14, {pace}).days.forEach((x) => { if (x.day.trip && x.day.trip.way >= 3) bad.push(x.day.trip.w); }); return bad; }); check("дальние поездки сами в план не попадают", !far.length, far.join());
    const rule = await p.evaluate(() => { const bad = []; let n = 0; for (const [id, c] of Object.entries(CITIES)) for (const pace of [2, 3, 8]) for (let d = 1; d <= 7; d++) for (const x of c.trips) for (const y of c.trips) for (const start of ["2027-01-01", "2027-06-14"]) { const outs = [...new Set([x.w, y.w])], days = plan([id], d, {pace, outs, start}).days; n++; if (days.length !== d || days[0].day.trip) bad.push(`${id} ${d} ${outs}`); } return {n, bad}; }); check("первый день всегда в городе, число дней не меняется", !rule.bad.length, `${rule.n} планов ${rule.bad.slice(0, 4).join("; ")}`);
  },
  async () => { // поездки и места без фото: значок, а не пустая картинка
    const p = await open(`#trip=2x-roflpramvi-d14-p1-${key(70)}-t8`), r = await p.evaluate(() => { QZ.S.outOpen = true; QZ.render(); const rows = [...document.querySelectorAll(".out, #plan .spot-main")]; return {n: rows.length, icon: rows.filter((x) => x.querySelector(".no-ph svg")).length, bad: rows.filter((x) => { const w = x.dataset.out; return !x.querySelector(".no-ph svg") && !(x.querySelector("img") && x.querySelector("img").src.startsWith("data:image/webp") || (x.querySelector("img") && x.querySelector("img").dataset.key)); }).length}; }); check("у каждой строки фото или значок", r.n > 40 && r.icon > 5 && !r.bad, JSON.stringify(r));
  },
  async () => { // раскладка и клавиатура
    const out = []; for (const w of [320, 390, 768, 1280]) for (const l of ["kk", "ru", "en"]) { const p = await open(`#trip=2x-vipa-d7-p2-${key(70)}-xpam-t8`, l, {w}); const r = await p.evaluate(() => { document.querySelectorAll("#plan details, #outCard details").forEach((d) => { d.open = true; }); const o = []; if (document.documentElement.scrollWidth > innerWidth) o.push("шире экрана"); if ([...document.querySelectorAll(".out, .fast-sum, .cover, .spot-main")].some((x) => x.scrollWidth > x.clientWidth + 1)) o.push("не влезло"); if (/undefined|NaN/.test(document.querySelector("#view-result").innerText)) o.push("undefined"); return o; }); await p.evaluate(() => { QZ.S.view = "plan"; QZ.render(); }); if (await p.evaluate(() => document.querySelector("#pace").scrollWidth > document.querySelector("#pace").clientWidth + 1)) r.push("темп"); if (r.length) out.push(`${w} ${l}: ${r}`); await p.context().close(); }
    check("4 ширины, 3 языка: всё помещается", !out.length, out.join("; "));
  },
  async () => { // книжка PDF с фото-остановками без снимков
    const p = await open(`#trip=2x-viba-d6-p2-${key(70)}-t8`), r = await p.evaluate(async () => { const b = await QZ.makeBookPdf(); return (b.size || b.length || (b.blob && b.blob.size) || 0); }); check("книжка PDF собирается", r > 50000, r);
  }
];
await Promise.all(tests.map((f, i) => f().catch((e) => check(`часть ${i + 1}`, false, e.message))));
check("нет ошибок JavaScript", !errors.length, errors.join("; "));
await browser.close(); server.close(); console.log(fails ? `не прошло: ${fails}` : "всё в порядке"); process.exit(fails ? 1 : 0);
