// Рекламные макеты с фирменным QR-кодом: открытка для печати, пост и сторис для Instagram — в том же стиле, что и приложение.
// Запуск из папки проекта (сначала python3 tools/make_qr.py):  node tools/make_marketing.mjs
// Результат: marketing/qr-card-print.png (A6, 300 dpi), marketing/qr-post.png (1080×1350), marketing/qr-story.png (1080×1920).
// Значки, логотип, шрифт, контакты и число городов берутся из приложения (tools/brand.mjs).
// Фото — только CC0 и общественное достояние: Нотр-Дам (Ali Sabbagh, CC0) и Эйфелева башня (Benh LIEU SONG): подпись не обязательна.
import pw from "playwright";
import fs from "node:fs";
import {b64, css, freePhoto, icon, logo, shot, CITY_COUNT, MIST, NAVY, SUN, TG, WA} from "./brand.mjs";
const {chromium} = pw;

const QR = b64("marketing/qr-brand.png", "image/png");
const HEAD = `<!doctype html><html lang="kk"><head><meta charset="utf-8"><style>${css}
  .logo,h1,.sub,.card,.list,.foot,.pic{position:absolute}
  .card{background:#fff;color:${NAVY};text-align:center}.card img{display:block;margin:0 auto}
  .card .row{justify-content:center;font-weight:700}.card small{display:block;font-weight:500;color:#526179}
  .list{display:grid;font-weight:600}.list .ic,.foot .ic{color:${SUN}}
  .sub{color:${MIST}}.foot{display:flex;font-weight:600}
</style></head>`;
const FOOT = `<li class="row">${icon("whatsapp")}${WA}</li><li class="row">${icon("telegram")}@${TG}</li>`;

// 1) Открытка A6 для печати (105×148 мм при 300 dpi): текст и код не ближе 6 мм к краю
const PRINT = `${HEAD}<style>
  body{width:1240px;height:1748px}
  .logo{left:96px;top:96px;font-size:76px}
  h1{left:96px;top:226px;font-size:76px;line-height:1.13;white-space:nowrap}
  .sub{left:96px;top:512px;width:1040px;font-size:32px;line-height:1.42}
  .card{left:270px;top:646px;width:700px;padding:36px 36px 34px;border-radius:40px}.card img{width:628px;height:628px}
  .card .row{margin-top:16px;font-size:36px}.card small{margin-top:4px;font-size:26px}
  .list{left:96px;right:96px;top:1494px;grid-template-columns:repeat(4,auto);justify-content:space-between;font-size:31px}
  .foot{left:96px;right:96px;bottom:92px;gap:56px;font-size:32px;justify-content:center;padding-top:32px;border-top:2px solid rgba(255,255,255,.16)}
</style><body>${logo}
  <h1>Еуропаға саяхат пен<br>Шенген визасы —<br>бір қосымшада</h1>
  <p class="sub">Маршрут, шенгенская виза, сторис и помощь в поездке — в одном приложении. Тегін · Бесплатно</p>
  <div class="card"><img src="${QR}" alt=""><div class="row">${icon("camera")}Камераны бағыттаңыз</div><small>Наведите камеру — откроется приложение</small></div>
  <ul class="list"><li class="row">${icon("visa")}Виза</li><li class="row">${icon("route")}Маршрут</li><li class="row">${icon("story")}Сторис</li><li class="row">${icon("sos")}SOS</li></ul>
  <ul class="foot">${FOOT}</ul>
</body></html>`;

// 2) Пост Instagram 4:5: сверху фото, снизу всё важное
const POST = `${HEAD}<style>
  body{width:1080px;height:1350px}
  .pic{left:0;top:0;width:1080px;height:640px;background:url(${freePhoto("Notre-Dame de Paris", "notre-dame-de-paris")}) 50% 45%/cover}
  .logo{left:64px;top:706px;font-size:54px}
  h1{left:64px;top:796px;width:530px;font-size:50px;line-height:1.13}
  .list{left:64px;top:1046px;gap:15px;font-size:28px}
  .foot{left:64px;bottom:58px;gap:28px;font-size:22px;color:${MIST}}
  .card{right:64px;top:706px;width:400px;padding:26px 26px 26px;border-radius:32px}.card img{width:348px;height:348px}
  .card .row{margin-top:14px;font-size:27px}.card small{margin-top:4px;font-size:21px}
</style><body><div class="pic"></div>${logo}
  <h1>Шенген визасы мен саяхат жоспары&nbsp;— бір&nbsp;қосымшада</h1>
  <ul class="list"><li class="row">${icon("pin")}Еуропадағы ${CITY_COUNT} қала</li><li class="row">${icon("visa")}Құжаттар мен мерзімдер</li><li class="row">${icon("route")}Күн сайынғы маршрут</li><li class="row">${icon("sos")}Елшілік, 112, теңге курсы</li></ul>
  <ul class="foot">${FOOT}</ul>
  <div class="card"><img src="${QR}" alt=""><div class="row">${icon("camera")}Сканерлеңіз</div><small>Сканируйте · Тегін</small></div>
</body></html>`;

// 3) Сторис 9:16: сверху ~230 px и снизу ~260 px свободно — там имя профиля и строка ответа Instagram
const STORY = `${HEAD}<style>
  body{width:1080px;height:1920px}
  .pic{left:0;top:0;width:1080px;height:1010px;background:linear-gradient(180deg,transparent 55%,${NAVY} 97%),url(${freePhoto("Eiffel Tower", "eiffel-tower")}) 50% 0/cover}
  .logo{left:80px;top:250px;font-size:52px}
  h1{left:80px;top:908px;width:920px;font-size:68px;line-height:1.12}
  .sub{left:80px;top:1080px;font-size:32px}
  .card{left:80px;top:1164px;width:440px;padding:26px 26px 24px;border-radius:32px}.card img{width:388px;height:388px}
  .card .row{margin-top:14px;font-size:28px}
  .list{left:586px;top:1180px;gap:28px;font-size:34px}
  .foot{left:586px;top:1536px;display:grid;gap:14px;font-size:27px;color:${MIST}}
</style><body><div class="pic"></div>${logo}
  <h1>Сапарыңды жоспарла, визаны бізбен рәсімде</h1>
  <p class="sub">Еуропадағы ${CITY_COUNT} қала — бір қосымшада</p>
  <div class="card"><img src="${QR}" alt=""><div class="row">${icon("camera")}Сканерлеңіз · Тегін</div></div>
  <ul class="list"><li class="row">${icon("route")}Маршрут</li><li class="row">${icon("visa")}Шенген визасы</li><li class="row">${icon("story")}Сторис</li><li class="row">${icon("sos")}SOS</li></ul>
  <ul class="foot">${FOOT}</ul>
</body></html>`;

fs.mkdirSync("marketing", {recursive: true});
const browser = await chromium.launch(), page = await browser.newPage();
await shot(page, PRINT, 1240, 1748, "marketing/qr-card-print.png");
await shot(page, POST, 1080, 1350, "marketing/qr-post.png");
await shot(page, STORY, 1080, 1920, "marketing/qr-story.png");
await browser.close();
