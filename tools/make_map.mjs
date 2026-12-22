// Готовит контуры карты Европы для схемы маршрута (константа MAP в блоке qz-data файла src/index.src.html).
// Источник: Natural Earth 1:50m (общественное достояние) из npm-пакета world-atlas.
// Нужен только если меняется охват карты, например при добавлении города за её границами.
//   npm i --no-save world-atlas topojson-client topojson-simplify
//   node tools/make_map.mjs            — печатает строку «const MAP = {…};», её вставить в qz-data
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(process.cwd() + "/");
const topo = require("topojson-client"), simp = require("topojson-simplify");
const world = JSON.parse(fs.readFileSync(require.resolve("world-atlas/countries-50m.json"), "utf8"));

// охват и масштаб: 1 градус долготы = K единиц; проекция Меркатора (та же, что в приложении, функция mapXY)
const BOX = {west: -16, east: 38, north: 59, south: 34}, K = 100, MIN_AREA = 60;
const merc = (lat) => (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;
const XY = ([lon, lat]) => [(lon - BOX.west) * K, (merc(BOX.north) - merc(Math.max(-85, Math.min(85, lat)))) * K];
const W = Math.round((BOX.east - BOX.west) * K), H = Math.round((merc(BOX.north) - merc(BOX.south)) * K);

// упрощаем контуры уже в координатах карты: мелочь меньше MIN_AREA кв. единиц не видна
let t = topo.quantize ? world : world;
const tr = world.transform, abs = world.arcs.map((arc) => { let x = 0, y = 0; return arc.map(([dx, dy]) => { x += dx; y += dy; return XY([x * tr.scale[0] + tr.translate[0], y * tr.scale[1] + tr.translate[1]]); }); });
t = simp.presimplify({...world, transform: null, arcs: abs});
t = simp.simplify(t, MIN_AREA);

// обрезка многоугольника рамкой (Сазерленд — Ходжман), рамка чуть шире видимой области
const M = 40, edges = [[0, -M, 1], [0, W + M, -1], [1, -M, 1], [1, H + M, -1]];
const clipRing = (ring) => edges.reduce((pts, [ax, lim, s]) => {
  const out = [], inside = (p) => (p[ax] - lim) * s >= 0;
  pts.forEach((p, i) => {
    const q = pts[(i + pts.length - 1) % pts.length], pi = inside(p), qi = inside(q);
    if (pi !== qi) { const k = (lim - q[ax]) / (p[ax] - q[ax]); out.push([q[0] + (p[0] - q[0]) * k, q[1] + (p[1] - q[1]) * k]); }
    if (pi) out.push(p);
  });
  return out;
}, ring);
const inBox = (p) => p[0] >= -M && p[0] <= W + M && p[1] >= -M && p[1] <= H + M;
const area = (r) => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
// компактная запись: целые числа, относительные команды
const pathOf = (pts, close) => {
  let [x, y] = pts[0].map(Math.round), d = `M${x} ${y}l`, first = true;
  pts.slice(1).forEach((p) => { const nx = Math.round(p[0]), ny = Math.round(p[1]), dx = nx - x, dy = ny - y; if (!dx && !dy) return; d += (first || dx < 0 ? "" : " ") + dx + (dy < 0 ? "" : " ") + dy; first = false; x = nx; y = ny; });
  return first ? "" : d + (close ? "z" : "");
};
const land = topo.merge(t, t.objects.countries.geometries);
const landD = land.coordinates.flatMap((poly) => poly).map((ring) => clipRing(ring.slice(0, -1))).filter((r) => r.length > 2 && area(r) > 250).map((r) => pathOf(r, true)).join("");
const mesh = topo.mesh(t, t.objects.countries, (a, b) => a !== b);
const segs = [];
mesh.coordinates.forEach((line) => { let cur = []; line.forEach((p) => { if (inBox(p)) cur.push(p); else { if (cur.length > 1) segs.push(cur); cur = []; } }); if (cur.length > 1) segs.push(cur); });
const bordersD = segs.map((l) => pathOf(l, false)).join("");
process.stdout.write(`const MAP = {west: ${BOX.west}, north: ${BOX.north}, k: ${K}, w: ${W}, h: ${H},\n  land: "${landD}",\n  borders: "${bordersD}"};\n`);
process.stderr.write(`контуры ${landD.length} байт, границы ${bordersD.length} байт, поле ${W}x${H}\n`);
