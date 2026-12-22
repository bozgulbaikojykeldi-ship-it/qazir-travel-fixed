// Общие части картинок и макетов: логотип, значки, шрифт, цвета, контакты и число городов берутся из самого приложения
// (src/index.src.html, fonts/), поэтому превью ссылки и реклама всегда выглядят так же, как приложение.
import fs from "node:fs";

export const SRC = fs.readFileSync("src/index.src.html", "utf8");
export const b64 = (path, type) => `data:${type};base64,${fs.readFileSync(path).toString("base64")}`;
const pick = (re, what) => { const m = SRC.match(re); if (!m) throw new Error("не нашёл в src/index.src.html: " + what); return m[1]; };

export const NAVY = "#0B2545", CYAN = "#1BB3D1", SUN = "#FFC22E", MIST = "#A5B7C9";
export const WA = pick(/whatsappLabel: "([^"]+)"/, "номер WhatsApp"), TG = pick(/telegram: "([^"]+)"/, "Telegram");
export const CITY_COUNT = (pick(/const CITIES = (\{[\s\S]*?\n\});/, "CITIES").match(/^  \w+: \{/gm) || []).length;

const sprite = Object.fromEntries([...SRC.matchAll(/<symbol id="i-([\w-]+)" viewBox="0 0 24 24">([\s\S]*?)<\/symbol>/g)].map((m) => [m[1], m[2]]));
export function icon(name) {
  if (!sprite[name]) throw new Error("нет значка: " + name);
  const brand = ["whatsapp", "telegram", "instagram"].includes(name);
  return `<svg class="ic" viewBox="0 0 24 24" ${brand ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"'}>${sprite[name]}</svg>`;
}
// знак и надпись «qazir.travel» — те же контуры, что в шапке приложения
const MARK = pick(/<svg class="mark"[^>]*>([\s\S]*?)<\/svg>/, "знак"), WORD = pick(/<svg class="word"[^>]*>([\s\S]*?)<\/svg>/, "надпись");
export const logo = `<span class="logo"><svg class="mark" viewBox="0 0 56 56">${MARK}</svg><svg class="word" viewBox="0 -18.4 138.5 24">${WORD}</svg></span>`;

// Фото только со свободной от подписи лицензией (CC0 или общественное достояние): на макете нет места для автора.
export function freePhoto(key, slug) {
  const row = SRC.match(new RegExp(`"${key}": \\{[^}]*license: "([^"]+)"`)) || [];
  if (!/^(CC0|Public domain)/.test(row[1] || "")) throw new Error(`${key}: лицензия «${row[1]}» требует подписи автора — выберите другое фото`);
  return b64(`photos/${slug}.webp`, "image/webp");
}
const faces = ["cyrillic-ext", "cyrillic", "latin-ext", "latin"].map((n) => {
  const range = pick(new RegExp(`onest-${n}\\.woff2"\\) format\\("woff2"\\);unicode-range:([^}]+)\\}`), "шрифт " + n);
  return `@font-face{font-family:"Onest";font-weight:100 900;src:url(${b64(`fonts/onest-${n}.woff2`, "font/woff2")}) format("woff2");unicode-range:${range}}`;
}).join("");
export const css = `${faces}
*{box-sizing:border-box}body{margin:0;position:relative;overflow:hidden;background:${NAVY};color:#fff;font-family:Onest,sans-serif;-webkit-font-smoothing:antialiased}
h1,p,ul{margin:0;padding:0;list-style:none}h1{font-weight:700;letter-spacing:-.025em;text-wrap:balance}
.ic{width:1.2em;height:1.2em;flex:none}.logo{display:inline-flex;align-items:center;gap:.28em;color:#fff}.logo .mark{height:1em;width:1em;overflow:visible}.logo .word{height:.8667em;width:auto;aspect-ratio:138.5/24;overflow:visible}
.row{display:flex;align-items:center;gap:.5em}`;

// страница → PNG
export async function shot(page, html, w, h, path) {
  await page.setViewportSize({width: w, height: h});
  await page.setContent(html, {waitUntil: "load"});
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));
  const over = await page.evaluate(([w, h]) => [...document.querySelectorAll("h1,p,li,.row,.logo")].filter((e) => { const r = e.getBoundingClientRect(); return r.right > w || r.bottom > h || e.scrollWidth > e.clientWidth + 2; }).map((e) => e.textContent.trim().slice(0, 40)), [w, h]);
  if (over.length) throw new Error(`${path}: текст не помещается — ${over.join("; ")}`);
  await page.screenshot({path, clip: {x: 0, y: 0, width: w, height: h}});
  console.log("✓", path);
}
