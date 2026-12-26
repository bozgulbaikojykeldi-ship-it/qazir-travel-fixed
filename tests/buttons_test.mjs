// Ни одной «мёртвой» кнопки: на каждом экране и в каждом окне нажимаем всё, что выглядит нажимаемым, каждый раз
// с чистого состояния, и смотрим, что произошло: изменился экран, открылось окно или ссылка, скопирован текст, скачан файл.
// Запуск из папки проекта: node tests/buttons_test.mjs [ширина] [язык]   (сеть закрыта)
import pw from "playwright";
const {chromium} = pw;
const FILE = process.env.QZ_FILE || "file://" + process.cwd() + "/index.html";
const [W, LANG] = [+(process.argv[2] || 390), process.argv[3] || "ru"], phone = W < 960;
const SCREENS = ["result", "plan", "guide", "trip", "phrases", "prayer", "visa", "story", "place", "more", "check"];
let fails = 0; const errors = [];
const check = (name, ok, extra) => { if (!ok) fails++; console.log(`${ok ? "OK  " : "FAIL"} ${name}${extra ? " — " + extra : ""}`); };

// помощники внутри страницы
function helpers() {
  const log = [], wait = (ms) => new Promise((r) => setTimeout(r, ms)), one = (q) => document.querySelector(q);
  window.open = (u) => { log.push(u); return null; };
  Object.defineProperty(navigator, "clipboard", {value: {writeText: async (s) => { log.push(s); }}});
  if (window.speechSynthesis) speechSynthesis.speak = (u) => { log.push(u.text); };
  addEventListener("click", (e) => { const a = e.target.closest && e.target.closest("a[href]"); if (a && !a.getAttribute("href").startsWith("#")) { log.push(a.href); e.preventDefault(); } });
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) log.push(this.download); else click.call(this); };

  const WINDOWS = {more: () => one("#bnav [data-more]").click(), place: () => one(".story-card .read").click(), story: () => QZ.openStoryStudio({type: "place", id: "vienna-schonbrunn"})};
  const root = (v) => (WINDOWS[v] ? one("#modalSheet") : document.body), closeX = () => one("#modalBackdrop:not(.hidden) .modal-close");
  const sig = (e) => [e.tagName, (e.getAttribute("aria-label") || e.innerText || (e.closest("label") || e).innerText || "").trim().replace(/\s+/g, " ").slice(0, 50), ...e.getAttributeNames().filter((x) => x === "id" || x.startsWith("data-")).map((x) => `${x}=${e.getAttribute(x)}`)].join(" ");
  const live = (v) => [...root(v).querySelectorAll("button, a[href], summary, input[type=checkbox]")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && !e.disabled && getComputedStyle(e).visibility !== "hidden"; });
  const chosen = (e) => ["aria-pressed", "aria-selected", "aria-checked"].some((x) => e.getAttribute(x) === "true") || e.getAttribute("aria-current") === "page";
  const picture = () => { const c = one("#stCanvas"); if (!c) return 0; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let h = 0; for (let k = 0; k < d.length; k += 997) h = (h * 31 + d[k]) | 0; return h; };
  const state = () => [...document.body.children].filter((e) => e.tagName !== "SCRIPT").map((e) => e.outerHTML).join("") + [document.documentElement.dataset.theme, location.hash, QZ.S.view, scrollY >> 3, picture(), document.activeElement.tagName + document.activeElement.id].join("|");
  let start = null;
  window.__buttons = {
    async show(v, lang) {
      if (!start) { start = {}; for (const [k, x] of Object.entries(QZ.S)) try { start[k] = structuredClone(x); } catch (e) { /* картинки не копируем */ } }
      if (closeX()) { closeX().click(); await wait(50); }
      localStorage.clear();
      Object.assign(QZ.S, structuredClone(start), {openDays: null, lang, cities: ["vienna", "venice", "budapest"], startCity: "vienna", autoEnd: true, days: 9, start: "2030-04-22", kids: [8], people: 3, view: WINDOWS[v] ? "guide" : v});
      document.querySelectorAll("#planCredits details[open]").forEach((d) => { d.open = false; }); // этот список не пересобирается при перерисовке и остаётся открытым
      QZ.render(); scrollTo(0, 0); if (WINDOWS[v]) WINDOWS[v](); await wait(WINDOWS[v] ? 40 : 5);
    },
    list(v) { const seen = {}; return live(v).map((e) => { const s = sig(e); seen[s] = (seen[s] ?? -1) + 1; return {s, n: seen[s], chosen: chosen(e)}; }); },
    async press(v, s, n) {
      const e = live(v).filter((x) => sig(x) === s)[n]; if (!e) return "кнопка пропала";
      if (!WINDOWS[v]) scrollTo(0, 240); // «План» на плане и логотип возвращают наверх
      await wait(5); log.length = 0; const was = state(); e.click();
      for (let i = 0; i < 25; i++) { await wait(i < 5 ? 10 : 40); if (log.length || state() !== was) return ""; }
      return "ничего не произошло";
    },
    // карточки «Историй мест»: кнопок больше сотни и все одинаковые — подряд, не пересобирая экран
    async cards() {
      const bad = [], all = [...document.querySelectorAll("#guideCards [data-open-place], #guideCards [data-open-story]")];
      for (const e of all) {
        e.click(); await wait(5); const m = one("#modalBackdrop:not(.hidden) #modalSheet");
        if (!m || (e.dataset.openStory ? !m.querySelector("#stCanvas") : m.innerText.length < 200)) bad.push(sig(e));
        if (closeX()) closeX().click(); await wait(15);
      }
      return {n: all.length, bad};
    }
  };
}

const browser = await chromium.launch(), total = {n: 0};
async function screen(v) {
  const ctx = await browser.newContext({viewport: {width: W, height: 860}, isMobile: phone, hasTouch: phone, reducedMotion: "reduce", serviceWorkers: "block"});
  await ctx.route(/^https?:\/\//, (r) => r.abort()); await ctx.addInitScript(helpers);
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(`${v}: ${e.message}`));
  await p.goto(FILE); await p.waitForFunction(() => window.QZ && document.querySelector("[data-city]"));
  await p.evaluate(([v, l]) => __buttons.show(v, l), [v, LANG]);
  const dead = []; let n = 0;
  if (v === "guide") { const c = await p.evaluate(() => __buttons.cards()); n += c.n; dead.push(...c.bad); }
  // шапка и нижнее меню на всех экранах одни и те же: проверяем их на «Плане»
  const menu = /^(BUTTON|A) .*(data-view=|data-lang=|data-theme-toggle|data-more=|data-t=skipLink)/;
  for (const x of await p.evaluate((v) => __buttons.list(v), v)) {
    if (x.chosen || (v !== "plan" && v !== "more" && menu.test(x.s) && x.n === 0) || (v === "guide" && /data-open-(place|story)=/.test(x.s))) continue;
    await p.evaluate(([v, l]) => __buttons.show(v, l), [v, LANG]);
    const r = await p.evaluate(([v, s, n]) => __buttons.press(v, s, n), [v, x.s, x.n]).catch((e) => e.message.split("\n")[0]);
    n++; if (r) dead.push(`${x.s}: ${r}`);
  }
  total.n += n; check(`${v}: нажато ${n}, все что-то делают`, n > 0 && !dead.length, dead.join(" | ").slice(0, 600)); await ctx.close();
}
const queue = SCREENS.filter((v) => phone || v !== "more"); // меню «Ещё» есть только на телефоне
await Promise.all(Array.from({length: 4}, async () => { while (queue.length) { const v = queue.shift(); try { await screen(v); } catch (e) { check(v, false, e.message.split("\n")[0]); } } }));
check("нет ошибок JavaScript", !errors.length, errors.join(" | ").slice(0, 300));
await browser.close();
console.log(`${W} px, ${LANG}: всего нажато ${total.n}`); console.log(fails ? `\nпровалено: ${fails}` : "\nвсё в порядке"); process.exit(fails ? 1 : 0);
