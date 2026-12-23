// Каждый город добавлен полностью: дорога до всех остальных, обратный вылет, праздники, климат, посольство, код ссылки, фото, тексты на трёх языках.
// Отдельно — Лаутербруннен: праздники кантона Берн, Юнгфрауйох занимает весь день, зимой закрытый Трюммельбах заменяется.
// Запуск из папки проекта: node tests/cities_test.mjs   (сеть закрыта)
import pw from "playwright";
const {chromium} = pw;
const browser = await chromium.launch(), page = await browser.newPage(); let fails = 0; const errors = [];
const check = (name, ok, extra) => { if (!ok) fails++; console.log(`${ok ? "OK  " : "FAIL"} ${name}${extra ? " — " + String(extra).slice(0, 400) : ""}`); };
page.on("pageerror", (e) => errors.push(e.message)); await page.route(/^https?:/, (r) => r.abort());
await page.goto(process.env.QZ_FILE || "file://" + process.cwd() + "/index.html"); await page.waitForFunction(() => window.QZ && typeof THUMBS === "object");
const r = await page.evaluate(() => {
  const ids = Object.keys(CITIES), bad = {pair: [], base: [], lang: [], spot: [], price: []}, D = (y, m, d) => new Date(y, m - 1, d), three = (o, w) => { if (!o || ["kk", "ru", "en"].some((l) => !o[l] || !String(o[l]).trim())) bad.lang.push(w); };
  const cyr = /[А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]/, kz = /[ӘәҒғҚқҢңӨөҰұҮүҺһІі]/;
  ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => { const l = TRAVEL[a + "|" + b] || TRAVEL[b + "|" + a]; if (!l || !(l.h > 0) || !["train", "flight", "mixed", "bus"].includes(l.mode) || !(l.p === null || (l.p.length === 2 && l.p[0] <= l.p[1]))) bad.pair.push(a + "–" + b); else three(l.via, a + "–" + b); if (TRAVEL[a + "|" + b] && TRAVEL[b + "|" + a]) bad.pair.push(a + "–" + b + " дважды"); }));
  ids.forEach((id) => { const c = CITIES[id], need = {обратно: RETURN_FLIGHTS.cities[id], климат: CLIMATE[id] && CLIMATE[id].hi.length === 12 && ["lo", "days"].every((k) => !CLIMATE[id][k] || CLIMATE[id][k].length === 12), праздники: QZ.holidayOn(id, D(2027, 1, 1)), посольство: EMBASSIES.some((e) => e.country === c.country.en), "часовой пояс": PR_TZ[c.country.en], код: TRIP_CODE[id], обложка: PHOTOS[c.photoKey], язык: PHRASES[c.lang], районы: STAY[id]};
    Object.entries(need).forEach(([k, v]) => { if (!v) bad.base.push(`${id}: ${k}`); }); ["name", "country", "history", "fact", "transport"].forEach((k) => three(c[k], `${id}.${k}`)); if (cyr.test([c.name.en, c.history.en, c.fact.en, c.transport.en].join())) bad.lang.push(id + ": кириллица в английском"); if (kz.test([c.history.ru, c.fact.ru, c.transport.ru].join())) bad.lang.push(id + ": казахские буквы в русском");
    ["stay", "food", "activity"].forEach((k) => { if (c[k] ? c[k].length !== 5 || c[k].some((x, i) => x[0] > x[1] || (i && x[0] < c[k][i - 1][0])) : k !== "activity") bad.price.push(`${id}.${k}`); });
    [...c.spots, ...c.trips].forEach((s) => { three(s.n, s.w); if (s.note) three(s.note, s.w + " note"); if (!PHOTOS[s.w]) bad.spot.push(s.w + ": нет фото"); if (s.ll && Math.hypot((s.ll[0] - c.center[0]) * 111, (s.ll[1] - c.center[1]) * 75) > 40) bad.spot.push(s.w + ": далеко от города");
      if (s.storyId) { ["tagline", "history", "fact", "tip"].forEach((k) => three(s[k], `${s.w}.${k}`)); if (!/^https:/.test(s.source || "")) bad.spot.push(s.w + ": нет источника"); } }); });
  if (new Set(Object.values(TRIP_CODE)).size !== ids.length) bad.base.push("коды городов повторяются");
  const plan = (days, y, m, d, pace, style) => { Object.assign(QZ.S, {pace, style}); return QZ.planCity("lauterbrunnen", days, D(y, m, d), true); }, alone = [], winter = plan(3, 2027, 1, 15, 3, "mix");
  for (const pace of [2, 3, 4]) for (const style of ["mix", "classic", "modern"]) for (let n = 2; n <= 10; n++) plan(n, 2027, 7, 10, pace, style).days.forEach((x) => { const k = dayItems(x); if (k.includes("Jungfraujoch") && k.length > 1) alone.push([pace, style, n].join()); });
  const h = (id, y, m, d) => { const x = QZ.holidayOn(id, D(y, m, d)); return x ? x.ru : ""; };
  return {n: ids.length, bad, alone, winter: winter.days.flatMap(dayItems), moved: winter.moved.map((m) => m.key), jf: plan(2, 2027, 7, 10, 3, "mix").days.some((x) => dayItems(x).includes("Jungfraujoch")),
    hol: [h("lauterbrunnen", 2027, 1, 2), h("lauterbrunnen", 2027, 3, 26), h("lauterbrunnen", 2027, 5, 1), h("lugano", 2027, 5, 1), h("lauterbrunnen", 2027, 8, 1), h("lugano", 2027, 1, 2)], cal: (() => { Object.assign(QZ.S, {lang: "ru", cities: ["lauterbrunnen"], days: 5, start: "2027-07-10", pace: 3, style: "mix"}); return QZ.icsText().replace(/\r\n /g, ""); })()};
});
for (const [k, name] of [["pair", "между всеми городами есть дорога, без повторов"], ["base", "у каждого города есть обратный вылет, климат, праздники, посольство, код и обложка"], ["lang", "все тексты на трёх языках"], ["spot", "у каждого места есть фото, координаты рядом с городом, у историй — источник"], ["price", "бюджеты: пять ступеней по возрастанию"]]) check(`${name} (городов: ${r.n})`, !r.bad[k].length, r.bad[k].slice(0, 12).join("; "));
check("Юнгфрауйох занимает весь день при любом темпе и есть уже в поездке на 2 дня", !r.alone.length && r.jf, r.alone.join(" | "));
check("зимой закрытый Трюммельбах заменяется другим местом", !r.winter.includes("Trümmelbach Falls") && r.moved.includes("Trümmelbach Falls"), r.winter.join(", "));
check("праздники Лаутербруннена — кантон Берн, Лугано — Тичино", /Берхтольд/.test(r.hol[0]) && !!r.hol[1] && !r.hol[2] && !!r.hol[3] && !!r.hol[4] && !r.hol[5], JSON.stringify(r.hol));
check("напоминание в календаре: Юнгфрауйох с заметкой о брони места", /Юнгфрауйох[^]*бронь места обязательна/.test(r.cal));
check("нет ошибок JavaScript", !errors.length, errors.join(" | ")); await browser.close();
console.log(fails ? `\nпровалено: ${fails}` : "\nвсё в порядке"); process.exit(fails ? 1 : 0);
