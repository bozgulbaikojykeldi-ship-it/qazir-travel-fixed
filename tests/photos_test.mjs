// Фотографии: у каждой есть файл, превью, автор и лицензия; снимок не растянут и достаточно крупный для сторис 1080×1920.
// Запуск из папки проекта: node tests/photos_test.mjs   (сеть закрыта)
import pw from "playwright";
import fs from "node:fs";
const {chromium} = pw;
let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log(`${ok ? "OK  " : "FAIL"} ${name}${extra ? " — " + String(extra).slice(0, 500) : ""}`); };
// размер WebP из заголовка файла (VP8, VP8L, VP8X)
function webp(file) {
  const b = fs.readFileSync(file), id = b.toString("latin1", 12, 16);
  if (b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WEBP" || b.readUInt32LE(4) + 8 !== b.length) return null;
  if (id === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff, b.length];
  if (id === "VP8L") { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1, b.length]; }
  if (id === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1, b.length];
  return null;
}
const browser = await chromium.launch(), page = await browser.newPage(); await page.route(/^https?:\/\//, (r) => r.abort());
await page.goto(process.env.QZ_FILE || "file://" + process.cwd() + "/index.html"); await page.waitForFunction(() => window.QZ && typeof THUMBS === "object");
const d = await page.evaluate(() => ({photos: PHOTOS, slugs: Object.fromEntries(Object.keys(PHOTOS).map((k) => [k, QZ.photoSlug(k)])), story: Object.fromEntries(Object.keys(PHOTOS).map((k) => [k, QZ.storyPhoto(k)])), thumbs: Object.keys(THUMBS),
  covers: Object.values(CITIES).map((c) => c.photoKey), stories: Object.values(CITIES).flatMap((c) => c.spots.filter((s) => s.storyId).map((s) => s.w)),
  spots: Object.values(CITIES).flatMap((c) => [...c.spots.map((s) => s.w), ...(c.trips || []).map((t) => t.w).filter(Boolean)])}));
const keys = Object.keys(d.photos), big = new Set([...d.covers, ...d.stories]), size = {};
for (const k of keys) { const f = `photos/${d.slugs[k]}.webp`; size[k] = fs.existsSync(f) ? webp(f) : null; }
// размер оригинала; если в записи есть c, взята только часть снимка (слева, сверху, ширина, высота в процентах)
const full = (k) => { const {w, h, c} = d.photos[k]; return c ? [w * c[2] / 100, h * c[3] / 100] : [w, h]; }, ratio = (k) => full(k)[0] / full(k)[1];
const none = keys.filter((k) => !size[k]);
check(`у всех ${keys.length} фото есть целый файл`, !none.length, none.join());
const noPhoto = [...new Set([...d.spots, ...big])].filter((k) => !d.photos[k]);
check("у каждого места, поездки на день и города есть фото", !noPhoto.length, noPhoto.join());
const anon = keys.filter((k) => !d.photos[k].author || !/^(CC0|CC BY(-SA)? \d\.\d( \w+)?|Public domain|FAL|Attribution|No restrictions)/.test(d.photos[k].license || ""));
check("у каждого фото указаны автор и свободная лицензия", !anon.length, anon.map((k) => `${k}: ${d.photos[k].author} / ${d.photos[k].license}`).join("; "));
// откуда снимок: каталог на сервере Wikimedia (p) или страница на Flickr (u) — ровно одно из двух
const lost = keys.filter((k) => { const {p, u} = d.photos[k]; return !p === !u || (p ? !/^(commons|en)\/[0-9a-f]\/[0-9a-f]{2}$/.test(p) : !/^https:\/\/www\.flickr\.com\/photos\/[^/]+\/\d+\/$/.test(u)); });
check("у каждого фото есть страница источника", !lost.length, lost.join());
const same = {}; keys.forEach((k) => { const id = d.photos[k].u || d.photos[k].file; (same[id] = same[id] || []).push(k); }); const dup = Object.entries(same).filter(([, v]) => v.length > 1);
check("одно фото не стоит у разных мест", !dup.length, dup.map(([f, v]) => v.join(" = ")).join("; "));
const bent = keys.filter((k) => size[k] && Math.abs(size[k][0] / size[k][1] / ratio(k) - 1) > 0.02);
check("пропорции файла те же, что у оригинала (не растянут, не перепутан)", !bent.length, bent.join());
const blown = keys.filter((k) => size[k] && size[k][0] > full(k)[0] + 2);
check("фото не увеличены искусственно", !blown.length, blown.join());
const small = keys.filter((k) => size[k] && Math.max(size[k][0], size[k][1]) < 900);
check("длинная сторона каждого фото не меньше 900 px", !small.length, small.map((k) => `${k} ${size[k].slice(0, 2).join("×")}`).join("; "));
// сторис заполняет 1080×1920: снимок, который в ней стоит (свой вертикальный или обычный), не должен растягиваться больше чем в 1,6 раза
const soft = [...big].map((k) => d.story[k]).filter((k) => size[k]).map((k) => [k, Math.max(1080 / size[k][0], 1920 / size[k][1])]).filter(([, x]) => x > 1.6);
check(`фото для сторис (${big.size}) достаточно крупные`, !soft.length, soft.map(([k, x]) => `${k} ×${x.toFixed(2)}`).join("; "));
const own9 = keys.filter((k) => k.endsWith(" (story)")), odd = own9.filter((k) => !big.has(k.slice(0, -8)) || d.story[k.slice(0, -8)] !== k || !(size[k] && size[k][0] >= 1080 && size[k][1] >= 1920));
check(`отдельные снимки для сторис (${own9.length}): место есть, размер полный`, !odd.length, odd.join());
const mid = [...big].filter((k) => { const f = `photos/m/${d.slugs[k]}.webp`, s = fs.existsSync(f) ? webp(f) : null; return !s || Math.max(s[0], s[1]) < 780 || s[2] > 220e3 || Math.abs(s[0] / s[1] / ratio(k) - 1) > 0.02; });
check("у обложек и мест с историей есть лёгкий средний кадр", !mid.length, mid.join());
const t = new Set(d.thumbs), tn = keys.filter((k) => !t.has(k)), te = d.thumbs.filter((k) => !d.photos[k]);
check("превью есть у каждого фото и нет лишних", !tn.length && !te.length, [...tn, ...te].join());
const own = new Set(keys.map((k) => d.slugs[k] + ".webp")), extra = [...fs.readdirSync("photos").filter((f) => f.endsWith(".webp") && !own.has(f)), ...fs.readdirSync("photos/m").filter((f) => !own.has(f))];
check("в папке photos/ нет лишних файлов", !extra.length, extra.join());
await browser.close();
console.log(fails ? `\nпровалено: ${fails}` : "\nвсё в порядке"); process.exit(fails ? 1 : 0);
