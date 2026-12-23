// Единый вид приложения: значки из одного набора (без эмодзи), одинаковые словари трёх языков, нет горизонтальной прокрутки
// на ширинах 360–1440, у кнопок есть названия и удобный размер, у картинок — описания.
// Запуск из папки проекта: node tests/ui_test.mjs   (сеть закрыта)
import pw from "playwright";
import fs from "node:fs";
const {chromium} = pw;
const FILE = process.env.QZ_FILE || "file://" + process.cwd() + "/index.html";
const VIEWS = ["plan", "result", "visa", "trip", "guide", "phrases", "check", "prayer"], LANGS = ["kk", "ru", "en"], WIDTHS = [360, 390, 430, 768, 1024, 1440];
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2300}-\u{23FF}\u{FE0F}]/u;
const browser = await chromium.launch();
let fails = 0; const errors = [];
const check = (name, ok, extra) => { if (!ok) fails++; console.log(`${ok ? "OK  " : "FAIL"} ${name}${extra ? " — " + String(extra).slice(0, 400) : ""}`); };
async function open(width, theme = "light") {
  const ctx = await browser.newContext({viewport: {width, height: width < 960 ? 844 : 900}, isMobile: width < 960, hasTouch: width < 960});
  await ctx.route(/^https?:\/\//, (r) => r.abort());
  await ctx.addInitScript((t) => { localStorage.setItem("qz_theme", JSON.stringify(t)); localStorage.setItem("qz_lang", '"kk"'); }, theme);
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.on("pageerror", (e) => errors.push(width + ": " + e.message));
  await page.goto(FILE); await page.waitForFunction(() => window.QZ && document.querySelector("[data-city]"));
  // план подлиннее: пять городов, дети, январь — видны праздники, погода и переезды всех видов
  await page.evaluate(() => Object.assign(QZ.S, {cities: ["vienna", "venice", "amsterdam", "budapest", "florence"], days: 14, people: 4, kids: [8, null], start: "2027-04-24", cur: "KZT"}));
  return page;
}
const show = (page, view, lang) => page.evaluate(([v, l]) => { QZ.S.lang = l; QZ.S.view = v; QZ.S.openDays = null; QZ.render(); document.querySelectorAll("details").forEach((d) => { d.open = true; }); }, [view, lang]);

// 1. словарь: одинаковые ключи, подстановки {…} и число форм во всех языках
{
  const p = await open(390);
  const r = await p.evaluate(() => {
    const out = [], sh = (v) => (Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v).join() : typeof v), ph = (v) => (typeof v === "string" ? (v.match(/\{\w+\}/g) || []).sort().join() : "");
    const keys = new Set(["kk", "ru", "en"].flatMap((l) => Object.keys(T[l])));
    for (const k of keys) {
      const v = ["kk", "ru", "en"].map((l) => T[l][k]);
      if (v.some((x) => x === undefined || x === null || (x === "" && k !== "ageWord"))) out.push("нет " + k); // ageWord: «6 жас», а по-русски и по-английски — просто «6»
      else if (!/Forms$/.test(k) && (new Set(v.map(sh)).size > 1 || new Set(v.map(ph)).size > 1)) out.push("разное устройство " + k);
    }
    return {out, n: keys.size};
  });
  check(`словарь: ${r.n} текстов есть на трёх языках и устроены одинаково`, !r.out.length, r.out.join("; "));
  const src = fs.readFileSync("src/index.src.html", "utf8"), code = src.slice(src.indexOf("<script>", src.indexOf("qz-data")));
  const used = new Set([...code.matchAll(/\bt\("(\w+)"\)|\btf\("(\w+)"/g)].map((m) => m[1] || m[2])), statics = [...src.matchAll(/data-t="(\w+)"/g)].map((m) => m[1]);
  const none = await p.evaluate((ks) => ks.filter((k) => T.ru[k] === undefined), [...used, ...statics]);
  check("все ключи, к которым обращается код, есть в словаре", !none.length, none.join());
  await p.context().close();
}
// 2. по ширинам: прокрутка вбок, значки, эмодзи, названия кнопок — во всех разделах и языках
const bad = {over: [], use: new Set(), emoji: new Set(), name: new Set(), alt: 0, ids: new Set(), h1: new Set(), tap: new Set(), undef: new Set()};
const jobs = WIDTHS.flatMap((w) => LANGS.map((l) => [w, l]));
await Promise.all(Array.from({length: 4}, async () => {
  while (jobs.length) {
    const [w, lang] = jobs.shift(), p = await open(w, w % 4 ? "dark" : "light");
    for (const v of VIEWS) {
      await show(p, v, lang);
      const r = await p.evaluate(([w, emo]) => {
        const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
        const main = document.querySelector("body"), rx = new RegExp(emo, "u"), name = (e) => (e.getAttribute("aria-label") || e.getAttribute("aria-labelledby") || e.innerText || e.title || "").trim();
        const btns = [...document.querySelectorAll("button,a[href],summary,select,input:not([type=file])")].filter(vis);
        const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
        return {over: document.documentElement.scrollWidth - w, wide: [...document.querySelectorAll("body *")].filter((e) => vis(e) && e.getBoundingClientRect().right > w + 1 && !e.closest(".chips,.guide-filters,#phLangs,svg,.sr")).slice(0, 2).map((e) => e.tagName + "." + e.className),
          use: [...document.querySelectorAll("use")].map((u) => u.getAttribute("href")).filter((h) => !document.querySelector(h)),
          emoji: rx.test(main.innerText) ? main.innerText.split("\n").filter((x) => rx.test(x)).slice(0, 3) : [],
          undef: /undefined|\bNaN\b|\[object|\{\w+\}/.test(main.innerText) ? main.innerText.split("\n").filter((x) => /undefined|\bNaN\b|\[object|\{\w+\}/.test(x)).slice(0, 3) : [],
          name: btns.filter((e) => !name(e) && !(e.id && document.querySelector(`label[for="${e.id}"]`)) && !e.closest("label")).map((e) => e.outerHTML.slice(0, 90)),
          alt: [...document.images].filter((i) => !i.hasAttribute("alt")).length, dup: ids.filter((x, i) => ids.indexOf(x) !== i),
          h1: [...document.querySelectorAll("h1")].filter(vis).length,
          // пальцем: кнопки не ниже 36 px (ссылки внутри текста не считаем)
          tap: w < 960 ? btns.filter((e) => (e.tagName !== "A" || e.matches(".btn,.pill-btn")) && !e.closest("label")).filter((e) => { const b = e.getBoundingClientRect(); return b.height < 35.5 || b.width < 30; }).map((e) => `${e.className || e.tagName} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`) : []};
      }, [w, EMOJI.source]);
      if (r.over > 0) bad.over.push(`${w} ${lang} ${v}: +${r.over} ${r.wide}`);
      r.use.forEach((x) => bad.use.add(x)); r.emoji.forEach((x) => bad.emoji.add(x)); r.name.forEach((x) => bad.name.add(x)); r.dup.forEach((x) => bad.ids.add(x)); r.tap.forEach((x) => bad.tap.add(x)); r.undef.forEach((x) => bad.undef.add(`${lang} ${v}: ${x}`)); bad.alt += r.alt;
      if (r.h1 !== 1) bad.h1.add(`${v}: ${r.h1}`);
    }
    await p.context().close();
  }
}));
check(`нет прокрутки вбок: ${WIDTHS.join(", ")} px × 3 языка × ${VIEWS.length} разделов`, !bad.over.length, bad.over.join("; "));
check("все значки есть в наборе (пустых мест нет)", !bad.use.size, [...bad.use].join());
check("в интерфейсе нет эмодзи вместо значков", !bad.emoji.size, [...bad.emoji].join(" | "));
check("нет «undefined», «NaN» и незаполненных подстановок", !bad.undef.size, [...bad.undef].join(" | "));
check("у каждой кнопки, ссылки и поля есть название", !bad.name.size, [...bad.name].join(" | "));
check("у каждой картинки есть alt", !bad.alt, bad.alt);
check("id не повторяются", !bad.ids.size, [...bad.ids].join());
check("на каждом экране один главный заголовок", !bad.h1.size, [...bad.h1].join());
check("кнопки на телефоне не ниже 36 px", !bad.tap.size, [...bad.tap].join("; "));
// 2б. тесные ширины: название города не рвётся посреди слова, дни стоят в один ряд, самая длинная сумма не заходит под кнопку
{
  const out = [];
  await Promise.all([320, 360, 390, 960, 1024, 1180].map(async (w) => {
    const p = await open(w);
    for (const lang of LANGS) out.push(...(await p.evaluate(([w, lang]) => {
      const r = [], box = (e) => e.getBoundingClientRect(), tag = (x) => r.push(`${w} ${lang}: ${x}`);
      Object.assign(QZ.S, {lang, view: "plan", tier: 4, days: 14, cities: ["paris", "barcelona", "rome", "venice", "vienna", "amsterdam", "budapest", "prague"]}); QZ.render();
      document.querySelectorAll(".city .nm b").forEach((b) => { if (box(b).height > parseFloat(getComputedStyle(b).fontSize) * 1.9) tag("рвётся «" + b.textContent + "»"); });
      Object.assign(QZ.S, {view: "result", days: 10, cities: ["lauterbrunnen", "milan", "amsterdam"]}); QZ.render();
      document.querySelectorAll(".tot-pics figcaption b").forEach((b) => { if (b.scrollWidth > b.clientWidth + 1 || box(b).height > parseFloat(getComputedStyle(b).fontSize) * 1.9) tag("в шапке поездки не помещается «" + b.textContent + "»"); });
      Object.assign(QZ.S, {view: "plan", days: 14, cities: ["paris", "barcelona", "rome", "venice", "vienna", "amsterdam", "budapest", "prague"]}); QZ.render();
      if (new Set([...document.querySelectorAll("#days button")].map((b) => Math.round(box(b).top))).size > 1) tag("дни в два ряда");
      if (document.documentElement.scrollWidth > w) tag("прокрутка вбок");
      if (w < 960) {
        const b = document.querySelector("#barInfo b"), s = [...b.querySelectorAll("span")].find((x) => box(x).width > 2) || b, rg = document.createRange(); rg.selectNodeContents(s);
        if (rg.getBoundingClientRect().right > box(document.querySelector("#go")).left - 4) tag("сумма под кнопкой: " + s.textContent);
        if (!/\d/.test(s.textContent)) tag("нет суммы");
      }
      return r;
    }, [w, lang])));
    await p.context().close();
  }));
  check("тесные ширины 320–1180 px: слова целы, дни в один ряд, сумма не под кнопкой", !out.length, out.join("; "));
}
// 3. исходник: значки, которые просит код и данные, есть в спрайте; эмодзи нет и в данных
{
  const src = fs.readFileSync("src/index.src.html", "utf8"), have = new Set([...src.matchAll(/<symbol id="i-([\w-]+)"/g)].map((m) => m[1]));
  const want = new Set([...src.matchAll(/\bicon\("([\w-]+)"/g), ...src.matchAll(/href="#i-([\w-]+)"/g)].map((m) => m[1]));
  const none = [...want].filter((x) => !have.has(x));
  check(`значки кода есть в спрайте (${want.size} из ${have.size})`, want.size > 40 && !none.length, none.join());
  const em = src.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => EMOJI.test(l.replace(/\/\/.*$|\/\*.*?\*\//g, "")));
  check("в исходнике нет эмодзи", !em.length, em.slice(0, 4).map(([i, l]) => i + ": " + l.trim().slice(0, 70)).join(" | "));
}
check("нет ошибок JavaScript", !errors.length, errors.join(" | "));
await browser.close();
console.log(fails ? `\nпровалено: ${fails}` : "\nвсё в порядке"); process.exit(fails ? 1 : 0);
