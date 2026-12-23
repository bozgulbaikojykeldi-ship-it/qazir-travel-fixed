// Ошибки, найденные при обновлении 2026-12-22, — чтобы не вернулись: дата идущей поездки, память телефона,
// «Назад» и окна, чужая ссылка поверх своего плана, свой порядок городов, перевод цен, праздники Нидерландов, надпись в сторис.
// Запуск из папки проекта: node tests/regress_test.mjs   (сеть закрыта)
import pw from "playwright";
const {chromium} = pw;
const FILE = process.env.QZ_FILE || "file://" + process.cwd() + "/index.html";
const browser = await chromium.launch();
let fails = 0; const errors = [];
const check = (name, ok, extra) => { if (!ok) fails++; console.log(`${ok ? "OK  " : "FAIL"} ${name}${extra ? " — " + extra : ""}`); };
// каждая проверка — в своём «телефоне»: чистая память, русский язык
async function phone(storage = {}, opt = {}) {
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, ...opt});
  await ctx.route(/^https?:\/\//, (r) => r.abort());
  await ctx.addInitScript((st) => { if (sessionStorage.getItem("seeded")) return; sessionStorage.setItem("seeded", "1"); for (const [k, v] of Object.entries(st)) localStorage.setItem(k, v); }, {qz_lang: '"ru"', ...storage});
  const page = await ctx.newPage(); page.setDefaultTimeout(6000); page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(FILE); await page.waitForFunction(() => window.QZ && document.querySelector("[data-city]"));
  return page;
}
const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const plan = (o) => ({qz_plan: JSON.stringify({tier: 2, style: "mix", cities: ["vienna", "budapest"], autoEnd: true, days: 7, people: 2, kids: [], pace: 3, start: iso(40), ...o})});
const view = (p, v) => p.evaluate((v) => { document.querySelector(`#bnav [data-view="${v}"]`)?.click(); }, v);

const tests = [
  async () => { // дата поездки, которая уже идёт, не сбрасывается
    const p = await phone(plan({start: iso(-2)}));
    check("поездка идёт третий день: дата начала не меняется", (await p.evaluate(() => QZ.S.start)) === iso(-2));
    await p.click("#go"); await p.waitForSelector("#plan .card");
    check("прошедшие дни свёрнуты под кнопку, сегодняшний виден", (await p.locator("[data-past-toggle]").count()) === 1 && (await p.locator("#plan details.day").count()) === 5, String(await p.locator("#plan details.day").count()));
    const last = await phone(plan({start: iso(-6)})), over = await phone(plan({start: iso(-7)}));
    check("последний день — ещё та же поездка, на следующий — новая дата через 60 дней", (await last.evaluate(() => QZ.S.start)) === iso(-6) && (await over.evaluate(() => QZ.S.start)) === iso(60));
  },
  async () => { // ссылка на идущую поездку
    const p = await phone(), code = `2x-vibu-d7-p2-${iso(-1).replace(/-/g, "")}`;
    const r = await p.evaluate((c) => QZ.parseTripCode(c), code);
    check("ссылка на идущую поездку открывается со своей датой", r && r.start === iso(-1), JSON.stringify(r && r.start));
  },
  async () => { // мусор в памяти телефона
    const bad = {qz_plan: '{"tier":99,"style":"zzz","cities":["vienna","atlantis",5,null,"vienna"],"startCity":"atlantis","days":"много","people":-4,"kids":"нет","pace":7,"start":"2026-02-31"}',
      qz_trips: '{"a":1}', qz_visited: "[1,2]", qz_checks: "null", qz_vdocs: '"x"', qz_cur: '"XXX"', qz_cvCur: "42", qz_rate: '{"ts":9999999999999,"KZT":"abc"}', qz_story_style: "[]", qz_theme: "{"};
    const n = errors.length, p = await phone(bad);
    const s = await p.evaluate(() => ({c: QZ.S.cities.join(), t: QZ.S.tier, st: QZ.S.style, d: QZ.S.days, p: QZ.S.people, k: QZ.S.kids.length, pace: QZ.S.pace, cur: QZ.S.cur, trips: QZ.S.trips.length}));
    check("испорченная память: приложение открывается, значения заменены на обычные", errors.length === n && JSON.stringify(s) === '{"c":"vienna","t":2,"st":"mix","d":7,"p":1,"k":0,"pace":3,"cur":"KZT","trips":0}', JSON.stringify(s));
    await p.click("#go"); await p.waitForSelector("#total .big");
    const bigs = await p.$eval("#total .big", (e) => e.textContent);
    check("сумма считается и с испорченным курсом", /\d/.test(bigs) && !/NaN|undefined/.test(await p.$eval("#view-result", (e) => e.textContent)), bigs);
    for (const v of ["visa", "trip", "guide", "phrases", "check", "prayer"]) await p.evaluate((v) => { QZ.S.view = v; QZ.render(); }, v);
    check("все разделы открываются без ошибок", errors.length === n, errors.slice(n).join(" | "));
  },
  async () => { // «Назад»: сначала окно, потом экран
    const p = await phone(plan({})), at = () => p.evaluate(() => ({v: QZ.S.view, m: !document.querySelector("#modalBackdrop").classList.contains("hidden")}));
    await p.click("#go"); await p.click("#bnav [data-more]");
    const open = await at(); await p.goBack(); const shut = await at(); await p.goBack(); const home = await at();
    check("«Назад» закрывает окно «Ещё», а экран остаётся", open.m && open.v === "result" && !shut.m && shut.v === "result", JSON.stringify([open, shut]));
    check("ещё раз «Назад» — на главный экран, а не вон из приложения", home.v === "plan" && !home.m, JSON.stringify(home));
    await p.goForward(); check("«Вперёд» возвращает план", (await at()).v === "result");
    await p.click("#bnav [data-more]"); await p.click('.more-item[data-view="guide"]'); await p.click("#guideCards .story-card [data-open-place]");
    await p.keyboard.press("Escape"); await p.waitForTimeout(80); const g = await at(); await p.goBack(); await p.waitForTimeout(80); const r = await at();
    check("окно закрыли клавишей Esc — лишнего «Назад» не нужно", !g.m && g.v === "guide" && r.v === "result", JSON.stringify([g, r]));
  },
  async () => { // обновление страницы
    const p = await phone(plan({})); await view(p, "visa"); await p.reload(); await p.waitForFunction(() => window.QZ);
    check("обновили страницу — остались в том же разделе", (await p.evaluate(() => QZ.S.view)) === "visa");
    await p.goBack(); await p.waitForTimeout(80);
    check("и «Назад» после обновления работает", (await p.evaluate(() => QZ.S.view)) === "plan");
  },
  async () => { // чужая ссылка не стирает свой план
    const p = await phone(plan({cities: ["paris", "rome", "milan"]}));
    await p.evaluate(() => { location.hash = "#trip=2x-vibu-d7-p2-20300601"; }); await p.waitForTimeout(250);
    const s = await p.evaluate(() => ({v: QZ.S.view, c: QZ.S.cities.join(), n: QZ.S.trips.length, a: QZ.S.trips[0] && QZ.S.trips[0].auto, h: location.hash}));
    check("ссылка открывается и в уже запущенном приложении", s.v === "result" && s.c === "vienna,budapest" && s.h === "", JSON.stringify(s));
    check("свой план сам сохранился в «Мои поездки»", s.n === 1 && s.a === true);
    await view(p, "plan"); const row = await p.$eval("#myTrips .mt-row", (e) => e.textContent);
    check("в списке видно, что он сохранён автоматически", /Париж/.test(row) && /сохранено автоматически/.test(row), row.trim().slice(0, 90));
    await p.click('[data-trip-open="0"]'); check("и открывается обратно", (await p.evaluate(() => QZ.S.cities.join())) === "paris,rome,milan");
  },
  async () => { // удаление поездки можно вернуть
    const p = await phone({...plan({}), qz_trips: '[{"code":"2x-viro-d7-p2-20300601","at":1},{"code":"2x-pami-d5-p1-20300701","at":2}]'});
    await p.click('[data-trip-del="0"]'); const left = await p.evaluate(() => QZ.S.trips.map((x) => x.code));
    await p.click("[data-trip-undo]"); const back = await p.evaluate(() => [QZ.S.trips.map((x) => x.code).join(), JSON.parse(localStorage.qz_trips).length]);
    check("удалили поездку — «Вернуть» ставит её на прежнее место", left.length === 1 && back[0] === "2x-viro-d7-p2-20300601,2x-pami-d5-p1-20300701" && back[1] === 2, JSON.stringify([left, back]));
  },
  async () => { // свой порядок городов: считаем честно
    const p = await phone(plan({cities: ["vienna", "rome", "budapest", "milan"], days: 10, manual: true})); await p.click("#go"); await p.waitForSelector("#routeCard .rsum");
    const r = await p.evaluate(() => ({txt: document.querySelector("#routeCard").textContent, order: QZ.S.route ? QZ.S.route.order : null}));
    check("свой порядок: нет слов про «оптимальный маршрут» и экономию", !/Оптимальный маршрут|уже оптимальный|точный оптимум/.test(r.txt), r.txt.slice(0, 60));
    check("свой порядок: сказано, насколько быстрее другой", /быстрее|короче/.test(r.txt));
    const m = await p.evaluate(() => { const ord = () => [...document.querySelectorAll("#manualOrder .ord b")].map((e) => e.textContent).join(); QZ.S.view = "plan"; QZ.render(); const a = ord(); document.querySelector('[data-move="rome:1"]').click(); return [a, ord(), document.querySelector('[data-move="vienna:-1"]').disabled]; });
    check("стрелки меняют порядок, крайние выключены", m[0] === "Вена,Рим,Будапешт,Милан" && m[1] === "Вена,Будапешт,Рим,Милан" && m[2], JSON.stringify(m));
  },
  async () => { // перевод цен: любые разделители
    const p = await phone(); await view(p, "trip");
    const cases = [["1 234,50", 1234.5], ["1.234,50", 1234.5], ["1,234.50", 1234.5], ["1,234", 1234], ["12,5", 12.5], ["0,234", 0.234], ["1.234.567", 1234567], ["", 0], ["abc", 0]];
    const got = await p.evaluate((cs) => cs.map(([a]) => { QZ.S.cv.amount = a; QZ.S.cv.cur = "EUR"; const h = QZ.cvOutHTML(); QZ.S.cv.cur = "KZT"; return [a, h.match(/cv-main">([^<]*)/)[1].replace(/[^\d,]/g, "")]; }), cases);
    const kzt = await p.evaluate(() => { QZ.S.cv.amount = "1"; QZ.S.cv.cur = "EUR"; return FX.EUR_KZT; });
    const wrong = got.filter(([, v], i) => Math.abs(+v.replace(",", ".") - Math.round(cases[i][1] * kzt)) > 1);
    check("перевод цен понимает 1 234,50 · 1.234,50 · 1,234.50 · 0,234", !wrong.length, JSON.stringify(wrong));
  },
  async () => { // Нидерланды: праздники и климат
    const p = await phone();
    const r = await p.evaluate(() => {
      const h = (d) => { const x = QZ.holidayOn("amsterdam", new Date(d + "T12:00:00")); return x ? (x.name && (x.name.ru || x.name)) || true : null; };
      return {k25: h("2025-04-26"), k25s: h("2025-04-27"), k27: h("2027-04-27"), k27b: h("2027-04-26"), may5: h("2027-05-05"), xmas: h("2027-12-26"), plain: h("2027-03-10"), cl: CLIMATE.amsterdam, all: Object.keys(CITIES).filter((c) => !CLIMATE[c] || !HOLIDAYS[CITIES[c].country.en])};
    });
    check("День короля: 27 апреля, а если это воскресенье — 26-го", !!r.k25 && !r.k25s && !!r.k27 && !r.k27b, JSON.stringify([r.k25, r.k25s, r.k27, r.k27b]));
    check("День освобождения и второй день Рождества известны, обычный день — нет", !!r.may5 && !!r.xmas && !r.plain);
    check("климат и праздники есть для всех городов", r.all.length === 0 && r.cl.hi.length === 12 && r.cl.lo.every((v, i) => v < r.cl.hi[i]), r.all.join());
  },
  async () => { // паспорт и имя не остаются в телефоне
    const p = await phone(plan({})); await view(p, "visa");
    await p.fill("#vpIssued", "2020-01-10"); await p.fill("#vpExpires", "2030-01-09"); await p.evaluate(() => { const n = document.querySelector("#vname"); if (n) { n.value = "IVANOV IVAN"; n.dispatchEvent(new Event("input", {bubbles: true})); } });
    await p.click("#go", {timeout: 500}).catch(() => {});
    const dump = await p.evaluate(() => JSON.stringify([{...localStorage}, {...sessionStorage}, location.href, document.cookie, QZ.shareUrl(), QZ.tripMessage ? QZ.tripMessage() : ""]));
    check("даты паспорта и имя не попадают в память телефона, ссылку и сообщение", !/2020-01-10|2030-01-09|IVANOV/i.test(dump));
  },
  async () => { // окно закрыли и тут же открыли другое (двойное нажатие): история не сдвигается, приложение не закрывается
    const p = await phone(plan({})); await p.evaluate(() => { document.querySelector("#go").click(); });
    const open = () => p.evaluate(() => !document.querySelector("#modalBackdrop").classList.contains("hidden")), tap = (n, last) => p.evaluate(async ([n, last]) => {
      const x = () => document.querySelector("#modalBackdrop:not(.hidden) .modal-close");
      for (let i = 0; i < n; i++) { document.querySelector("#bnav [data-more]").click(); x().click(); } if (last) document.querySelector("#bnav [data-more]").click(); await new Promise((r) => setTimeout(r, 250)); }, [n, last]);
    await tap(6, false); await tap(6, false); const a = [await p.evaluate(() => QZ.S.view), await open()];
    await tap(5, true); const b = [await p.evaluate(() => QZ.S.view), await open()];
    await p.goBack(); await p.waitForTimeout(150); const c = [await p.evaluate(() => QZ.S.view), await open()];
    await p.goBack(); await p.waitForTimeout(150); const d = [await p.evaluate(() => QZ.S.view), await open()];
    check("окна закрывают и открывают очень быстро: приложение на месте, «Назад» закрывает окно, потом экран", JSON.stringify([a, b, c, d]) === '[["result",false],["result",true],["result",false],["plan",false]]', JSON.stringify([a, b, c, d]));
  },
  async () => { // надпись «от руки» в сторис: длинные названия обрезались о край, если рукописный шрифт не загрузился
    const p = await phone();
    const r = await p.evaluate(async () => {
      const cv = document.createElement("canvas"); cv.width = 1080; cv.height = 1920; const g = cv.getContext("2d", {willReadFrequently: true}), out = {};
      const px = (st, on) => { st.script = on; stRender(cv); return g.getImageData(0, 0, 1080, 1920).data.slice(); };
      // края надписи — по самим пикселям: сравниваем картинку с надписью и без неё
      const edges = (st) => { const a = px(st, false), b = px(st, true); let l = 1080, r = -1; for (let i = 0, k = 0; i < a.length; i += 4, k++) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 120) { const x = k % 1080; if (x < l) l = x; if (x > r) r = x; } return [l, r]; };
      for (const id of ["florence", "budapest", "barcelona", "amsterdam"]) { QZ.openStoryStudio({type: "city", id}); S.st.bg = "dark"; out[id] = edges(S.st); }
      S.st.scriptText = "Ш".repeat(30); out.long = edges(S.st);
      S.st.scriptText = "Рим"; S.st.sdx = 3000; out.dragged = edges(S.st); S.st.sdx = -3000; out.left = edges(S.st);
      return out;
    });
    const bad = Object.entries(r).filter(([, [l, x]]) => !(l > 5 && x < 1075 && x > l));
    check("сторис: надпись «от руки» целиком в кадре — длинные города, 30 букв, перетаскивание за край", !bad.length, JSON.stringify(bad.length ? r : ""));
  },
  async () => { // своё фото в сторис: попадает в готовую картинку; маленькое — с предупреждением; не картинка — понятное сообщение, прежнее фото на месте
    const p = await phone();
    const pic = async (w, h, color) => Buffer.from(await p.evaluate(([w, h, color]) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.fillStyle = color; x.fillRect(0, 0, w, h); return c.toDataURL("image/png").split(",")[1]; }, [w, h, color]), "base64");
    const pick = async (name, buffer) => { await p.evaluate(() => { document.querySelector("#toast").textContent = ""; }); const [ch] = await Promise.all([p.waitForEvent("filechooser"), p.click('[data-st-bg="own"]')]); await ch.setFiles({name, mimeType: "image/png", buffer}); await p.waitForTimeout(250); };
    const look = () => p.evaluate(async () => { const im = await createImageBitmap(await QZ.stBlob()), c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const x = c.getContext("2d"); x.drawImage(im, 0, 0); const [r, g, b] = x.getImageData(540, 40, 1, 1).data;
      return {size: im.width + "×" + im.height, red: r > 120 && g < 60 && b < 60, own: [S.st.own.naturalWidth, S.st.own.naturalHeight].join("×"), toast: document.querySelector("#toast").textContent, want: {bad: T.ru.stBadFile, small: T.ru.stSmallPhoto.replace("{w}", 300).replace("{h}", 200)}}; });
    await p.evaluate(() => QZ.openStoryStudio({type: "place", id: "rome-colosseum"})); await p.click('[data-st-tab="bg"]');
    await pick("photo.png", await pic(1600, 1200, "#d01818")); const ok = await look();
    await pick("small.png", await pic(300, 200, "#1838d0")); const small = await look();
    await pick("text.png", Buffer.from("это не картинка")); const bad = await look();
    check("сторис: своё фото попадает в картинку 1080×1920", ok.size === "1080×1920" && ok.red && ok.own === "1600×1200" && !ok.toast, JSON.stringify(ok));
    check("сторис: маленькое фото — предупреждение; не картинка — понятное сообщение, прежнее фото остаётся", small.own === "300×200" && small.toast === small.want.small && bad.toast === bad.want.bad && bad.own === "300×200", small.toast + " | " + bad.toast);
  },
  async () => { // окно сторис в Safari: ширину колонки браузер брал из холста (1080 px), кнопки растягивались, текст шёл по букве в строке
    const out = [];
    for (const [width, height] of [[360, 640], [390, 844], [700, 500], [768, 1024], [1024, 600], [1470, 833]]) {
      const p = await phone({}, {viewport: {width, height}, isMobile: false});
      for (const lang of ["kk", "ru", "en"]) for (const fault of [false, true]) {
        await p.evaluate(([l, fault]) => { QZ.S.lang = l; QZ.render(); QZ.openStoryStudio({type: "place", id: "paris-orsay"});
          if (fault) document.querySelector("#modalSheet").insertAdjacentHTML("beforeend", "<style>.st-stage{aspect-ratio:auto!important}#stCanvas{height:auto!important}</style>"); }, [lang, fault]); // так размер холста считает Safari
        const bad = await p.evaluate(() => { const g = (q) => document.querySelector(q).getBoundingClientRect(), b = document.querySelector(".st-body"), s = g(".st-stage"), h = g(".st-hint"), btn = [...document.querySelectorAll(".st-actions .btn")].map((x) => [x.getBoundingClientRect().height, x.scrollWidth - x.clientWidth]);
          return [Math.abs(s.width / s.height - 9 / 16) > 0.01 && "превью не 9:16", b.scrollWidth > b.clientWidth + 1 && "прокрутка вбок", h.width < 200 && "подсказка узкая " + Math.round(h.width), btn.some(([y, x]) => y > 60 || x > 1) && "кнопки " + JSON.stringify(btn)].filter(Boolean).join(", "); });
        if (bad) out.push(`${width}×${height} ${lang}${fault ? " как в Safari" : ""}: ${bad}`);
        await p.evaluate(() => document.querySelector("#modalSheet .modal-close").click()); await p.waitForTimeout(30);
      }
      await p.context().close();
    }
    check("сторис: окно целое на всех ширинах и языках, даже если браузер берёт размер из холста (Safari)", !out.length, out.slice(0, 4).join("; "));
  },
  async () => { // напоминания в календарь (.ics): правильный файл, свои даты, без прошедших; кнопка в карточке «Поделиться» и во вкладке «Виза»
    const p = await phone(plan({cities: ["milan", "rome"], start: iso(120), days: 7}));
    const r = await p.evaluate((today) => { const ics = QZ.icsText(), ev = QZ.calEvents(), lines = ics.split("\r\n"), un = ics.replace(/\r\n /g, "");
      return {crlf: !/[^\r]\n/.test(ics), long: Math.max(...lines.map((l) => new TextEncoder().encode(l).length)), n: (ics.match(/BEGIN:VEVENT/g) || []).length, ev: ev.length, past: ev.filter((e) => e.date < new Date(today + "T00:00:00")).length,
        sums: ev.map((e) => e.sum), grazie: /Тайная вечеря|Санта-Мария-делле-Грацие/.test(un), dates: [...un.matchAll(/DTSTART;VALUE=DATE:(\d{8})/g)].map((m) => m[1]), end: un.trim().endsWith("END:VCALENDAR"), bad: /undefined|\{[a-z]+\}/.test(un)}; }, iso(0));
    check("календарь: файл по правилам (CRLF, строки ≤ 75 байт), события на свои даты, прошедших нет", r.crlf && r.long <= 75 && r.n === r.ev && r.ev >= 4 && !r.past && r.end && !r.bad && r.grazie, JSON.stringify(r).slice(0, 300));
    await p.click("#go"); await p.waitForSelector("#shareCard [data-cal-ics]");
    const [d] = await Promise.all([p.waitForEvent("download"), p.click("#shareCard [data-cal-ics]")]); const f = d.suggestedFilename();
    await view(p, "visa"); const inVisa = await p.locator("#view-visa [data-cal-ics]").count();
    check("календарь: кнопка скачивает .ics, есть и во вкладке «Виза»", /^Qazir-Travel-Milan-Rome-\d{4}-\d{2}-\d{2}\.ics$/.test(f) && inVisa === 1, f + " " + inVisa);
  }
];
// по 4 «телефона» сразу: независимые проверки идут параллельно
const queue = tests.slice(); await Promise.all(Array.from({length: 4}, async () => { while (queue.length) { const f = queue.shift(); try { await f(); } catch (e) { check("проверка прервалась", false, e.message.split("\n")[0]); } } }));
check("нет ошибок JavaScript", !errors.length, errors.join(" | ").slice(0, 300));
await browser.close();
console.log(fails ? `\nпровалено: ${fails}` : "\nвсё в порядке"); process.exit(fails ? 1 : 0);
