// Упрощённый планировщик и короткий результат (2026-12): бюджет и стиль по умолчанию, взрослые и дети,
// темп поездки, лёгкий день прилёта, итог в тенге/евро/долларах, свёрнутые дни и места, «Мои поездки», нижнее меню.
// Запуск из папки проекта: node tests/ux_test.mjs   (сеть закрыта)
import pw from "playwright";
const {chromium} = pw;
const FILE = process.env.QZ_FILE || "file://" + process.cwd() + "/index.html";
const browser = await chromium.launch();
const ctx = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
await ctx.route(/^https?:\/\//, (r) => r.abort());
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message));
let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log(`${ok ? "OK  " : "FAIL"} ${name}${extra ? " — " + extra : ""}`); };
const CYR = /[А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]/;

await page.goto(FILE); await page.waitForTimeout(300);
await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(300);
await page.click('[data-lang="ru"]');

// 1. по умолчанию «Комфорт» + «Микс»: достаточно выбрать город
const def = await page.evaluate(() => ({tier: QZ.S.tier, style: QZ.S.style, pace: QZ.S.pace, cur: QZ.S.cur, go: document.querySelector("#go").disabled}));
check("по умолчанию: Комфорт, Микс, 3 места в день, тенге", def.tier === 2 && def.style === "mix" && def.pace === 3 && def.cur === "KZT", JSON.stringify(def));
check("без города кнопка «Посмотреть план» выключена", def.go === true);
await page.click('[data-city="vienna"]');
check("один город — и кнопка включается", !(await page.evaluate(() => document.querySelector("#go").disabled)));
const nums1 = await page.$$eval("#view-plan section.step:not(.hidden) .num", (a) => a.map((x) => x.textContent).join(","));
check("номера шагов без пропусков (1 город)", nums1 === "1,2,3", nums1);
await page.click('[data-city="rome"]'); await page.click('[data-city="paris"]');
const nums2 = await page.$$eval("#view-plan section.step:not(.hidden) .num", (a) => a.map((x) => x.textContent).join(","));
check("номера шагов без пропусков (3 города)", nums2 === "1,2,3,4", nums2);
check("бюджет — 5 компактных кнопок в ряд", (await page.locator("#tiers button").count()) === 5 && (await page.locator("#tiers .opt").count()) === 0);

// 2. взрослые и дети
await page.click('[data-ppl="a:1"]'); await page.click('[data-ppl="k:1"]'); await page.click('[data-ppl="k:1"]');
await page.selectOption('[data-kid="0"]', "8"); await page.selectOption('[data-kid="1"]', "4");
const ppl = await page.evaluate(() => ({people: QZ.S.people, kids: QZ.S.kids, text: QZ.peopleText(), fee: QZ.visaFeeAll(), msg: QZ.visaMessage()}));
check("2 взрослых + 2 ребёнка = 4 человека", ppl.people === 4 && JSON.stringify(ppl.kids) === "[8,4]", JSON.stringify(ppl));
check("текст: «2 взрослых + 2 ребёнка (возраст: 8, 4)»", ppl.text === "2 взрослых + 2 ребёнка (возраст: 8, 4)", ppl.text);
check("сбор: 2 × 90 + 45 (8 лет) + 0 (4 года) = 225 €", ppl.fee.sum === 225 && ppl.fee.unknown === 0, JSON.stringify(ppl.fee));
check("в сообщении менеджеру — возраст детей", ppl.msg.includes("2 взрослых + 2 ребёнка (возраст: 8, 4)"));
await page.click('[data-ppl="a:-1"]');
check("взрослых не меньше одного: «−» выключается на 1", (await page.evaluate(() => QZ.S.people - QZ.S.kids.length)) === 1 && await page.isDisabled('[data-ppl="a:-1"]'));
await page.click('[data-ppl="a:1"]');

// 3. код ссылки несёт детей и темп и читается обратно
await page.click('[data-pace="2"]');
const code = await page.evaluate(() => QZ.tripCode());
check("код: -k0804 и -t2, ≤ 64 знаков, только A-Z a-z 0-9 _ -", /-k0804/.test(code) && /-t2/.test(code) && /^[A-Za-z0-9_-]{1,64}$/.test(code), code);
const back = await page.evaluate((c) => QZ.parseTripCode(c), code);
check("код читается обратно: дети, темп, люди", back && JSON.stringify(back.kids) === "[8,4]" && back.pace === 2 && back.people === 4, JSON.stringify(back));
const old = await page.evaluate(() => QZ.parseTripCode("2x-viropa-d7-p2-20270801"));
check("старые ссылки (без -k/-t) открываются: детей нет, темп 3", old && old.kids.length === 0 && old.pace === 3 && old.people === 2);
const unk = await page.evaluate(() => QZ.parseTripCode("2x-viropa-d7-p3-20270801-kxx"));
check("возраст не выбран (xx) → null", unk && unk.kids.length === 1 && unk.kids[0] === null);

// 4. темп: мест в день и лёгкий день прилёта
const pace = await page.evaluate(() => {
  const out = {};
  for (const p of [2, 3, 4]) {
    QZ.S.pace = p;
    const v = QZ.visaTrip(), plan = QZ.planTrip(v.route, v.per, v.start);
    const sizes = plan.days.filter((x) => x.day.spots).map((x) => x.day.spots.length);
    out[p] = {max: Math.max(...sizes), first: plan.days[0].day.spots.length, light: !!plan.days[0].day.light};
  }
  QZ.S.pace = 3;
  return out;
});
check("темп 2/3/4 — не больше 2/3/4 мест в день", pace[2].max <= 2 && pace[3].max === 3 && pace[4].max === 4, JSON.stringify(pace));
check("день прилёта на одно место меньше", pace[2].first === 1 && pace[3].first === 2 && pace[4].first === 3 && pace[3].light);
await page.click('[data-pace="3"]');

// 5. результат: итог в тенге, переключение валюты, свёрнутые дни
await page.click("#go"); await page.waitForTimeout(300);
const res = await page.evaluate(() => ({big: document.querySelector("#total .big").textContent, open: document.querySelectorAll("#plan details.day[open]").length,
  days: document.querySelectorAll("#plan details.day").length, wa: !document.querySelector("#barWa").classList.contains("hidden"),
  firstLite: !!document.querySelector("#plan details.day .lite"), order: ["total", "visaCard", "datesCard", "plan", "routeCard"].map((id) => Math.round(document.getElementById(id).getBoundingClientRect().top + scrollY))}));
check("итог в тенге", /₸/.test(res.big), res.big);
check("открыт только один день, остальные свёрнуты", res.open === 1 && res.days === 7, `${res.open}/${res.days}`);
check("на плане внизу — кнопка WhatsApp", res.wa);
check("у первого дня пометка «день прилёта»", res.firstLite);
check("на телефоне порядок: итог → виза → даты → дни → маршрут", res.order.every((v, i, a) => !i || v > a[i - 1]), res.order.join(" < "));
await page.click('[data-cur="EUR"]');
check("переключатель валюты → евро (и запоминается)", /€/.test(await page.textContent("#total .big")) && (await page.evaluate(() => localStorage.getItem("qz_cur"))) === '"EUR"');
await page.click('[data-cur="KZT"]');
await page.locator("#plan details.day").nth(2).locator("summary.dayhead").click();
await page.click('[data-cur="USD"]'); // перерисовка
check("открытый день не сворачивается после перерисовки", (await page.locator("#plan details.day[open]").count()) === 2);
await page.click("[data-days-all]");
check("«Открыть все дни»", (await page.locator("#plan details.day[open]").count()) === 7);
await page.click("[data-days-all]");
check("«Свернуть все»", (await page.locator("#plan details.day[open]").count()) === 0);
await page.click('[data-cur="KZT"]');
await page.locator("#plan details.day").first().locator("summary.dayhead").click();
check("место свёрнуто: кнопки спрятаны", !(await page.locator("#plan details.day[open] [data-visit]").first().isVisible()));
await page.locator("#plan details.day[open] summary.spot-main").first().click();
check("нажали на место — видны история и кнопки", await page.locator("#plan details.spot-item[open] [data-visit]").first().isVisible());

// 6. «Мои поездки»
await page.click("[data-save-trip]"); await page.waitForTimeout(100);
const trips = await page.evaluate(() => JSON.parse(localStorage.getItem("qz_trips") || "[]"));
check("поездка сохранена в телефоне", trips.length === 1 && trips[0].code === code.replace("-t2", ""), JSON.stringify(trips));
await page.click("#back"); await page.waitForTimeout(100);
check("на странице «План» — блок «Мои поездки»", (await page.locator("#myTrips .mt-row").count()) === 1);
await page.click('[data-city="paris"]'); // меняем план
await page.click("[data-trip-open='0']"); await page.waitForTimeout(200);
check("из «Моих поездок» открывается сохранённый план", (await page.evaluate(() => QZ.S.view === "result" && QZ.S.cities.join() === "vienna,rome,paris" && QZ.S.kids.join() === "8,4")));
await page.click("#back"); await page.click("[data-trip-del='0']");
check("поездку можно удалить", (await page.locator("#myTrips .mt-row").count()) === 0);

// 7. нижнее меню
check("вверху вкладок на телефоне нет, внизу 4 кнопки", !(await page.locator("#tabs").isVisible()) && (await page.locator("#bnav button").count()) === 4);
await page.click('#bnav [data-view="visa"]');
check("«Виза» из нижнего меню", await page.evaluate(() => QZ.S.view === "visa"));
await page.click("#bnav [data-more]");
check("«Ещё» показывает 4 раздела", (await page.locator(".more-list .more-item").count()) === 4);
await page.click('.more-list [data-view="check"]');
check("раздел открывается, окно закрывается", await page.evaluate(() => QZ.S.view === "check" && document.querySelector("#modalBackdrop").classList.contains("hidden")));
check("«Ещё» подсвечено в разделе из «Ещё»", (await page.getAttribute("#bnav [data-more]", "aria-current")) === "page");

// 8. английский: в развёрнутых днях и местах нет кириллицы
await page.click('[data-lang="en"]'); await page.click('#bnav [data-view="plan"]'); await page.click("#go"); await page.waitForTimeout(200);
await page.click("[data-days-all]");
await page.evaluate(() => document.querySelectorAll("#plan details.spot-item").forEach((d) => { d.open = true; }));
const enText = await page.evaluate(() => [...document.querySelectorAll("#total, #plan, #visaCard, #ppl")].map((e) => e.innerText).join("\n"));
const bad = enText.split("\n").filter((l) => CYR.test(l));
check("EN: в итоге и развёрнутых днях нет кириллицы", !bad.length, bad.slice(0, 3).join(" | "));
for (const l of ["kk", "ru", "en"]) {
  await page.click(`[data-lang="${l}"]`); await page.click('#bnav [data-view="plan"]'); await page.waitForTimeout(100);
  const tx = await page.evaluate(() => document.querySelector("#view-plan").innerText + document.querySelector("#bnav").innerText);
  check(`${l}: в планировщике нет undefined и {…}`, !tx.includes("undefined") && !/\{[a-z]+\}/i.test(tx));
}

// 9. ноутбук: нижнего меню нет, вкладки сверху
await page.setViewportSize({width: 1440, height: 900}); await page.waitForTimeout(100);
check("ширина 1440: вкладки сверху, нижнего меню нет", (await page.locator("#tabs").isVisible()) && !(await page.locator("#bnav").isVisible()));

console.log("ERRORS:", errors.length ? errors : "none");
console.log(fails ? `ПРОВАЛЕНО: ${fails}` : "ВСЁ ОК");
await browser.close();
process.exit(fails ? 1 : 0);
