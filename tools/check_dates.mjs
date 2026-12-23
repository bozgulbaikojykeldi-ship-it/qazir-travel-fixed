// Какие факты пора перепроверить: node tools/check_dates.mjs
// Срок тот же, что в приложении (RECHECK_MONTHS). Перепроверили по источнику — поменяйте дату в src/index.src.html и запустите ./build.sh
import {readFileSync} from "fs";
const src = readFileSync(new URL("../src/index.src.html", import.meta.url), "utf8").split("\n");
const months = +/const RECHECK_MONTHS = (\d+)/.exec(src.join("\n"))[1], now = new Date(); let due = 0, n = 0, owner = "";
src.forEach((line, i) => {
  const o = /^const ([A-Z_]+) = /.exec(line); if (o) owner = o[1];
  const m = /(?:checkedAt: |_CHECKED = )"(\d{4})-(\d\d)"/.exec(line); if (!m) return;
  const until = new Date(+m[1], +m[2] + months, 1), old = now > until; n++; if (old) due++;
  console.log(`${old ? "ПОРА  " : "ок    "} ${owner} — сверено ${m[1]}-${m[2]}, строка ${i + 1}`);
});
console.log(due ? `Перепроверить: ${due} из ${n}` : `Всё свежее: ${n}`); process.exitCode = due || !n ? 1 : 0;
