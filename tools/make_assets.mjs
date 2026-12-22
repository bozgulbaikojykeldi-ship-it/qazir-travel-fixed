// Рисует иконки приложения (icons/) и картинку превью ссылки (og.png) через Playwright.
// Запуск из папки проекта: node tools/make_assets.mjs [icons|og]   (нужен playwright: npm i playwright)
import pw from "playwright";
import fs from "node:fs";
import {css, freePhoto, icon, logo, shot, MIST, NAVY, SUN} from "./brand.mjs";
const {chromium} = pw;
const only = process.argv[2];

const LOGO = (size, pad) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 112 112">
  <rect width="112" height="112" fill="#0B2545"/>
  <g transform="translate(${56 - 28 * pad} ${56 - 28 * pad}) scale(${pad})">
    <circle cx="28" cy="28" r="17" fill="none" stroke="#1BB3D1" stroke-width="8"/>
    <path d="M38 38 Q46 46 56 50" fill="none" stroke="#FFC22E" stroke-width="8" stroke-linecap="round"/>
    <circle cx="28" cy="28" r="4.5" fill="#FFC22E"/>
  </g></svg>`;

// Превью ссылки в WhatsApp и Telegram: видно мелко, поэтому один заголовок, одно фото и три слова
const OG = () => `<!doctype html><html lang="kk"><head><meta charset="utf-8"><style>${css}
  body{width:1200px;height:630px}
  .pic{position:absolute;right:0;top:0;width:430px;height:630px;background:url(${freePhoto("Eiffel Tower", "eiffel-tower")}) 50% 22%/cover}
  .logo{position:absolute;left:68px;top:62px;font-size:56px}
  h1{position:absolute;left:68px;top:212px;width:680px;font-size:61px;line-height:1.14}
  p{position:absolute;left:68px;top:376px;width:620px;font-size:28px;line-height:1.4;color:${MIST};text-wrap:balance}
  ul{position:absolute;left:68px;bottom:58px;display:flex;gap:34px;font-size:27px;font-weight:600}
  li .ic{color:${SUN}}
</style></head><body><div class="pic"></div>${logo}
  <h1>Еуропаға саяхат және Шенген визасы</h1>
  <p>Маршрут, шенгенская виза и сторис — в одном приложении</p>
  <ul><li class="row">${icon("route")}Маршрут</li><li class="row">${icon("visa")}Виза</li><li class="row">${icon("story")}Сторис</li></ul>
</body></html>`;

const browser = await chromium.launch(), page = await browser.newPage();
if (only !== "og") {
  fs.mkdirSync("icons", {recursive: true});
  fs.writeFileSync("icons/icon.svg", LOGO(512, 1.3125));
  const app = (size, pad) => `<!doctype html><body style="margin:0;background:${NAVY}">${LOGO(size, pad).replace("<svg ", '<svg style="display:block" ')}</body>`;
  await shot(page, app(192, 1.3125), 192, 192, "icons/icon-192.png");
  await shot(page, app(512, 1.3125), 512, 512, "icons/icon-512.png");
  await shot(page, app(512, 1.0), 512, 512, "icons/icon-maskable-512.png"); // логотип в «безопасной зоне» 80 %
  await shot(page, app(180, 1.3125), 180, 180, "icons/apple-touch-icon.png");
}
if (only !== "icons") await shot(page, OG(), 1200, 630, "og.png");
await browser.close();
