// Понятная заявка (2026-12-23): любая длина 3–14 дней, проверка дат и людей перед отправкой, сообщение менеджеру, код заявки, срок годности фактов, граница.
// Запуск из папки проекта: node tests/enquiry_test.mjs   (сеть закрыта, сервер поднимает сам)
import pw from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const {chromium} = pw;
const FILE = process.env.QZ_FILE ? new URL(process.env.QZ_FILE) : path.join(process.cwd(), "index.html"), HTML = fs.readFileSync(FILE);
const server = http.createServer((q, r) => { r.writeHead(200, {"content-type": "text/html; charset=utf-8"}); r.end(HTML); }); await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const HOME = `http://localhost:${server.address().port}/`, browser = await chromium.launch(), errors = []; let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log(`${ok ? "OK  " : "FAIL"} ${name}${extra ? " — " + String(extra).slice(0, 420) : ""}`); };
async function open(hash = "", lang = "ru", {w = 390, now, dark} = {}) {
  const c = await browser.newContext({viewport: {width: w, height: 844}, serviceWorkers: "block", colorScheme: dark ? "dark" : "light"});
  await c.route((u) => u.hostname !== "localhost", (r) => r.abort());
  await c.addInitScript((l) => { if (!localStorage.getItem("qz_lang")) localStorage.setItem("qz_lang", JSON.stringify(l)); window.__open = []; addEventListener("click", (e) => { const a = e.target.closest("a[href^='https://wa.me']"); if (a && !e.defaultPrevented) { window.__open.push(a.href); e.preventDefault(); } }); }, lang);
  const p = await c.newPage(); p.setDefaultTimeout(15000); if (now) await p.clock.setFixedTime(now); p.on("pageerror", (e) => errors.push(e.message)); await p.goto(HOME + hash); await p.waitForFunction(() => window.QZ); return p;
}
const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }, key = (n) => iso(n).replace(/-/g, "");
const sent = (p) => p.evaluate(() => { const h = window.__open.at(-1); return h ? {n: window.__open.length, text: new URL(h).searchParams.get("text") || ""} : {n: 0, text: ""}; });
const modal = (p) => p.locator("#modalSheet .ask").count();
const pick = async (p, ...c) => { for (const x of c) await p.click(`[data-city="${x}"]`); await p.click("#go"); await p.waitForSelector("#barWa:visible"); };

const tests = [
  async () => { // длина поездки
    const p = await open(); await p.click('[data-city="rome"]'); const seen = [], step = async (d) => { await p.click(`#dayStep [data-day-step="${d}"]`); seen.push(await p.evaluate(() => QZ.S.days)); };
    await p.click('[data-days="3"]'); const low = await p.locator('#dayStep [data-day-step="-1"]').isDisabled(); for (let i = 0; i < 11; i++) await step(1); const high = await p.locator('#dayStep [data-day-step="1"]').isDisabled();
    check("кнопкой «+» доступна любая длина от 3 до 14 дней", seen.join() === "4,5,6,7,8,9,10,11,12,13,14" && low && high, seen.join());
    for (let i = 0; i < 5; i++) await step(-1); const code = await p.evaluate(() => QZ.tripCode()); await p.reload(); await p.waitForFunction(() => window.QZ);
    check("9 дней сохраняются после перезагрузки и есть в ссылке", (await p.evaluate(() => QZ.S.days)) === 9 && code.includes("-d9-"), code);
    for (const c of ["paris", "vienna", "prague", "budapest"]) await p.click(`[data-city="${c}"]`); await p.click('[data-days="5"]');
    check("дней не может быть меньше, чем городов", await p.locator('#dayStep [data-day-step="-1"]').isDisabled());
    const bad = await p.evaluate((start) => { const ids = Object.keys(QZ.TRIP_CODE), out = []; let n = 0; for (let d = 3; d <= 14; d++) for (let i = 0; i < ids.length; i++) for (let j = i; j < ids.length; j++) { const cities = [...new Set([ids[i], ids[j]])], r = QZ.parseTripCode(`2x-${cities.map((c) => QZ.TRIP_CODE[c]).join("")}-d${d}-p2-${start}`); n++; if (!r || r.days !== d) { out.push(`${cities} d${d}: ${r && r.days}`); continue; } Object.assign(QZ.S, r); const v = QZ.visaTrip(), days = v.list.reduce((a, e) => a + e.days, 0), it = QZ.itineraryText(); if (days !== d || /undefined|NaN/.test(it)) out.push(`${cities} d${d}: ${days}`); } return {n, out}; }, key(70));
    check("все длины, все города и пары: ссылка, дни и план для консульства сходятся", !bad.out.length && bad.n > 1200, `${bad.n} планов ${bad.out.slice(0, 4).join("; ")}`);
    const q = await p.evaluate((s) => ["d2", "d15", "d99"].map((d) => QZ.parseTripCode(`2x-vi-${d}-p1-${s}`)?.days), key(70)); check("чужая длина из ссылки (2, 15, 99) не ломает план", q.every((d) => d === undefined || (d >= 3 && d <= 14)), q.join());
  },
  async () => { // окно перед отправкой
    const p = await open("?s=ig"); check("метка источника убрана из адреса", !/[?&]s=/.test(p.url()), p.url()); await pick(p, "rome", "paris"); await p.click("#barWa");
    check("даты не трогали: сначала короткая проверка, WhatsApp не открыт", (await modal(p)) === 1 && (await sent(p)).n === 0);
    await p.click("[data-ask-go]"); await p.waitForTimeout(150); const a = await sent(p);
    check("можно отправить и без ответов: менеджер видит «ещё не выбраны»", a.n === 1 && /Даты: ещё не выбраны \(7 дней\)/.test(a.text) && !/срок|Подать на визу/i.test(a.text) && (await modal(p)) === 0, a.text.replace(/\n/g, " | "));
    check("код: кнопка, источник, 4 знака; одинаковый в пределах страницы", /код QZ-R-IG-[2-9A-HJ-NP-Z]{4}$/.test(a.text) && a.text.slice(-4) === (await p.evaluate(() => QZ.refCode("V").slice(-4))));
    await p.click("#barWa"); await p.waitForTimeout(100); check("второй раз не спрашиваем", (await sent(p)).n === 2 && (await modal(p)) === 0);
    check("метка источника не попадает в ссылку на план", !/[?&]s=|ig/i.test(await p.evaluate(() => QZ.shareUrl().split("qazir-travel-fixed/")[1])));
  },
  async () => { // точные даты и люди
    const p = await open(); await pick(p, "rome"); await p.click('#shareCard [data-wa="S"]'); await p.fill("#askStart", iso(80)); await p.click('#modalSheet [data-day-step="1"]'); await p.click('#modalSheet [data-ppl="a:1"]'); await p.click('#modalSheet [data-ppl="k:1"]'); await p.selectOption('#modalSheet [data-kid="0"]', "7");
    const shown = await p.evaluate(() => document.querySelector(".ask-text").textContent); await p.click("[data-ask-go]"); await p.waitForTimeout(150); const m = (await sent(p)).text, d = iso(80).split("-").reverse().join(".");
    check("ответы сразу в плане и в сообщении", m.includes(`Даты: ${d} – `) && /\(8 дней\)/.test(m) && /2 взрослых \+ 1 ребёнок \(возраст: 7\)/.test(m) && /QZ-S-[^-]{4}$/.test(m) && (await p.evaluate(() => QZ.S.days + ":" + QZ.S.people)) === "8:3", m.replace(/\n/g, " | "));
    check("показанный текст — ровно тот, что отправлен", shown === m); check("в сообщении не больше 8 строк с фактами", m.split("\n").filter((x) => /: /.test(x) && !/^—/.test(x)).length <= 8);
    check("срок подачи на визу назван", /Подать на визу: до \d\d\.\d\d\.\d{4}/.test(m));
    await p.click("[data-save-trip]"); await p.reload(); await p.waitForFunction(() => window.QZ); await p.evaluate(() => { QZ.S.known = {d: 0, p: 0}; }); await p.click("#back"); await p.click("[data-trip-open]"); await p.click("#barWa"); await p.waitForTimeout(100);
    check("свою сохранённую поездку переспрашивать не нужно", (await modal(p)) === 0 && (await sent(p)).n === 1);
  },
  async () => { // примерные даты, люди не решены; правка из плана
    const p = await open(); await pick(p, "vienna"); await p.click("#barWa"); await p.click('[data-ask-d="3"]'); await p.fill("#askStart", iso(90)); await p.click("[data-ask-p]"); await p.click("[data-ask-go]"); await p.waitForTimeout(150); const m = (await sent(p)).text;
    check("«примерно» и «ещё не решили» доходят до менеджера", /, примерно\)/.test(m) && /Человек: ещё не решили/.test(m), m.replace(/\n/g, " | "));
    await p.click("#total [data-ask]"); await p.fill("#askStart", iso(100)); await p.click("[data-ask-done]"); await p.waitForTimeout(150);
    check("даты и люди правятся прямо в плане", (await p.evaluate(() => QZ.S.start + QZ.S.known.d + QZ.S.view)) === iso(100) + "1result");
    await p.click("#total [data-ask]"); await p.keyboard.press("Escape"); check("Esc закрывает окно", (await modal(p)) === 0);
    await p.click('#bnav [data-view="plan"]'); await p.fill("#start", iso(75)); await p.click("#go"); check("дату выбрали в плане — она считается точной", (await p.evaluate(() => QZ.S.known.d)) === 1);
  },
  async () => { // присланный план, мало времени, поездка уже идёт
    const p = await open(`#trip=2x-vi-d7-p2-${key(30)}`); await p.click("#barWa"); check("план по чужой ссылке: даты спрашиваем", (await modal(p)) === 1); await p.click('[data-ask-d="1"]'); await p.click("[data-ask-go]"); await p.waitForTimeout(150);
    check("времени мало: менеджер видит «срочно»", /Подать на визу: до .+ — срочно/.test((await sent(p)).text)); await p.click('#bnav [data-view="visa"]'); check("клиент видит, сколько дней осталось", /Времени мало: .+ 15 дн\./.test(await p.innerText("#view-visa")));
    const on = await open(`#trip=2x-vi-d7-p2-${key(-2)}`); check("поездка уже идёт: визу не предлагаем", await on.evaluate(() => document.querySelector("#visaCard").classList.contains("hidden") && !/Подать на визу/.test(QZ.visaMessage())));
    await on.click('#bnav [data-view="trip"]'); const h = await on.evaluate(() => [...document.querySelectorAll("#view-trip a.btn-wa")].map((a) => new URL(a.href).searchParams.get("text") || "").join()); check("«В поездке»: в сообщении есть приветствие и код", /Qazir Travel/.test(h) && /QZ-H-/.test(h), h.replace(/\n/g, " | "));
  },
  async () => { // срок годности фактов
    const fresh = await open(`#trip=2x-vi-d7-p2-${key(60)}`), late = await open(`#trip=2x-vi-d7-p2-20280301`, "ru", {now: new Date("2027-12-15T09:00:00")}); const n = (p) => p.evaluate(() => { const c = (v) => { const a = v === "result" ? "#visaCard" : `#view-${v}`; document.querySelector(`#bnav [data-view="${v}"]`)?.click(); return /могло измениться/.test(document.querySelector(a).textContent); }; return [c("result"), c("visa"), c("trip")].join(); });
    const f = await n(fresh), l = await n(late); check("свежие факты без пометки, через год — «могло измениться»", f === "false,false,false" && l === "true,true,true", `${f} / ${l}`);
  },
  async () => { // граница
    for (const l of ["kk", "ru", "en"]) { const p = await open("", l); await p.click('#bnav [data-view="visa"]'); const r = await p.evaluate(() => { const c = document.querySelector(".br-list"); return {n: c.querySelectorAll("li").length, src: [...c.querySelectorAll("a")].map((a) => new URL(a.href).protocol).join(), ok: /EES/.test(c.textContent) && /ETIAS/.test(c.textContent) && !/undefined/.test(c.textContent)}; }); check(`граница, ${l}: три пункта, у каждого источник`, r.n === 3 && r.src === "https:,https:,https:" && r.ok); }
  },
  async () => { // окно помещается на экран на всех языках
    const out = []; for (const w of [320, 390, 768, 1280]) for (const l of ["kk", "ru", "en"]) { const p = await open(`#trip=2x-vi-d7-p3-${key(60)}-kxx`, l, {w, dark: l === "kk"}); await p.click(w < 1000 ? "#barWa" : '#shareCard [data-wa="S"]'); const r = await p.evaluate(() => { const m = document.querySelector("#modalSheet"), b = m.getBoundingClientRect(), s = m.querySelector("[data-ask-go]").getBoundingClientRect(), body = m.querySelector(".ask"); return [b.left >= 0 && b.right <= innerWidth, s.bottom <= innerHeight, body.scrollWidth <= body.clientWidth, [...m.querySelectorAll("button,a.btn")].every((x) => x.getBoundingClientRect().height >= 36 || !x.offsetParent)].join(); }); if (r !== "true,true,true,true") out.push(`${w} ${l}: ${r}`); await p.context().close(); }
    check("окно проверки помещается, кнопка отправки видна: 4 ширины, 3 языка", !out.length, out.join("; "));
  }
];
await Promise.all(tests.map((f, i) => f().catch((e) => check(`часть ${i + 1}`, false, e.message))));
check("нет ошибок JavaScript", !errors.length, errors.join("; "));
await browser.close(); server.close(); console.log(fails ? `не прошло: ${fails}` : "всё в порядке"); process.exit(fails ? 1 : 0);
