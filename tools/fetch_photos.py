#!/usr/bin/env python3
"""Готовит фото из PHOTOS (src/index.src.html) для сайта: скачивает с Wikimedia или берёт готовый файл с диска.

  photos/<slug>.webp    — большой кадр: обложка во всю ширину и сторис 1080x1920;
  photos/m/<slug>.webp  — средний кадр для карточек (обложки городов и места с историей).

Запуск из папки проекта:
  python3 tools/fetch_photos.py                  только недостающие
  python3 tools/fetch_photos.py --better         ещё и те, что можно взять крупнее, чем лежат сейчас
  python3 tools/fetch_photos.py --all            перекачать все
  python3 tools/fetch_photos.py "Colosseum" ...  только эти ключи PHOTOS (после замены файла в PHOTOS)
  python3 tools/fetch_photos.py "Paris (story)=eiffel.jpg" ...   взять снимок из файла на диске (фото с Flickr, свои фото)
  --contact=<сайт или e-mail>                    добавить к запросам, как с вами связаться (см. ниже)
Потом: сборка (build.sh / build.ps1). Превью в src/thumbs.html для новых фото скрипт обновит сам.

Wikimedia просит программы сообщать, как связаться с их владельцем; без этого отдаёт лишь несколько файлов в минуту
(ответ 429). Скрипт в любом случае ждёт столько, сколько она просит, но с --contact работает быстрее.
Контакт уходит только на upload.wikimedia.org и нигде не сохраняется.

Запись в PHOTOS: у фото с Wikimedia есть p (каталог файла на сервере), у фото с Flickr вместо него u (страница снимка) —
такие файлы скрипт не качает, их скачивают со страницы и передают через «ключ=файл». w и h — размер оригинала.
Ключ «Paris (story)» — отдельный вертикальный снимок для сторис: он нужен там, где обычное фото места
для кадра 9:16 слишком маленькое или плохо обрезается. Нет такого ключа — в сторис идёт обычное фото.
Поле c: [слева, сверху, ширина, высота] в процентах — взять только эту часть снимка (убрать лишнее по краям).

Фото никогда не увеличиваем: растянутый снимок хуже честного маленького.
Имя файла (slug) считается так же, как в приложении: функция photoSlug() в src/index.src.html.
"""
import io, json, os, random, re, shutil, subprocess, sys, tempfile, time, unicodedata, urllib.parse
from concurrent.futures import ProcessPoolExecutor
from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src", "index.src.html")
OUT = os.path.join(ROOT, "photos")
MID = os.path.join(OUT, "m")
UA = "static-travel-guide-photo-fetch/2.0"
WIDTHS = (960, 1280, 1920, 3840)  # Wikimedia отдаёт только стандартные ширины (иначе 400/429)
STORY = " (story)"  # «Paris (story)»: отдельный снимок для сторис, на карточках его нет
Image.MAX_IMAGE_PIXELS = 300_000_000


def slug(key):
    s = unicodedata.normalize("NFKD", key)
    s = "".join(ch for ch in s if not unicodedata.combining(ch)).lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def data():
    """PHOTOS из исходника и ключи, которым нужен большой кадр: обложки городов, места с историей (storyId) и готовые поездки."""
    js = r'''
const fs=require("fs"); const s=fs.readFileSync(process.argv[1],"utf8");
const a=s.indexOf("<script id=\"qz-data\">")+21, b=s.indexOf("</script>",a);
const m={exports:{}}; new Function("module", s.slice(a,b)+";module.exports={CITIES,PHOTOS,READY};")(m);
const big=new Set(); for (const c of Object.values(m.exports.CITIES)) { big.add(c.photoKey); c.spots.forEach((x)=>{ if (x.storyId) big.add(x.w); }); }
for (const r of Object.values(m.exports.READY)) big.add(r.ph);
console.log(JSON.stringify({big:[...big], photos:m.exports.PHOTOS}));'''
    out = subprocess.run(["node", "-e", js, SRC], capture_output=True, text=True, check=True).stdout
    d = json.loads(out)
    return d["photos"], set(d["big"])


def for_story(key, photos, big):
    """Нужен ли кадр во весь экран сторис: снимку «… (story)» и тем местам, у которых отдельного снимка нет."""
    return key.endswith(STORY) or (key in big and key + STORY not in photos)


def part(p):
    """Какую часть снимка берём (поле c, по умолчанию весь): её границы в долях и размер в пикселях оригинала."""
    x, y, w, h = (v / 100 for v in p.get("c") or (0, 0, 100, 100))
    return (x, y, x + w, y + h), round(p["w"] * w), round(p["h"] * h)


def target(w, h, story):
    """До какого размера уменьшать. Сторис 1080x1920 вырезается по высоте, поэтому ей нужны 1920 px в высоту."""
    k = min(max(1920 / h, 1080 / w), 3200 / max(w, h), 1) if story else min(1920 / max(w, h), 1)
    return max(1, round(w * k)), max(1, round(h * k))


def url(p, need):
    """Адрес файла: самая маленькая стандартная ширина не меньше need, а если таких нет — оригинал."""
    name = urllib.parse.quote(p["file"].replace(" ", "_"), safe="")
    base = "https://upload.wikimedia.org/wikipedia/"
    for w in WIDTHS:
        if need <= w < p["w"]:
            return base + re.sub(r"^([a-z]+)/", r"\1/thumb/", p["p"]) + "/" + name + "/" + str(w) + "px-" + name
    return base + p["p"] + "/" + name


def get(u, patience=3600):
    """Одно фото. На «429 Too many requests» ждём столько, сколько просит Wikimedia, но не дольше часа на фото."""
    if not shutil.which("curl"):
        sys.exit("Нужен curl")
    waited = 0
    while True:
        with tempfile.TemporaryDirectory() as d:
            body, head = os.path.join(d, "b"), os.path.join(d, "h")
            r = subprocess.run(["curl", "-sS", "-L", "-A", UA, "--max-time", "180", "-D", head, "-o", body, "-w", "%{http_code}", u], capture_output=True, text=True)
            code = r.stdout.strip()[-3:]
            if code == "200":
                return open(body, "rb").read()
            err = code + " " + r.stderr.strip()[:80]
            h = open(head, encoding="latin-1").read() if os.path.exists(head) else ""
        m = re.search(r"^retry-after:\s*(\d+)", h, re.I | re.M)
        pause = (int(m[1]) if m else 15) + random.random() * 3
        if code in ("400", "403", "404") or waited + pause > patience:
            raise RuntimeError(err)
        if pause > 60:
            print(f"  Wikimedia просит подождать {round(pause / 60)} мин (быстрее — с --contact=…)", flush=True)
        time.sleep(pause); waited += pause


def save(im, path, limit_kb, q0=78):
    """WebP; если файл тяжелее limit_kb — немного снижаем качество (не ниже 62)."""
    for q in range(q0, 61, -4):
        buf = io.BytesIO(); im.save(buf, "WEBP", quality=q, method=6)
        if buf.tell() <= limit_kb * 1024 or q <= 62:
            break
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "wb").write(buf.getvalue())


def make_mid(key):
    """photos/m/<slug>.webp из большого кадра: 960 px в ширину (вертикальные — 800)."""
    im = Image.open(os.path.join(OUT, slug(key) + ".webp")).convert("RGB")
    w = 960 if im.width >= im.height else 800
    if im.width > w:
        im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    save(im, os.path.join(MID, slug(key) + ".webp"), 170, 74)


def bump_media():
    """Фото заменили под тем же именем — меняем номер кэша в sw.js, иначе старые клиенты увидят прежний снимок."""
    p = os.path.join(ROOT, "sw.js"); s = open(p, encoding="utf-8").read()
    s, n = re.subn(r'const MEDIA = "qz-media-(\d+)";', lambda m: f'const MEDIA = "qz-media-{int(m[1]) + 1}";', s)
    assert n == 1, "в sw.js не найден MEDIA"
    open(p, "w", encoding="utf-8").write(s)


def main():
    args = sys.argv[1:]
    files = dict(a.split("=", 1) for a in args if "=" in a and not a.startswith("--"))  # «ключ=файл на диске»
    names = [a for a in args if not a.startswith("--") and "=" not in a] + list(files)
    contact = next((a.split("=", 1)[1].strip() for a in args if a.startswith("--contact=")), "")
    if contact:
        global UA
        UA += f" ({contact})"
    photos, big = data()
    slugs = [slug(k) for k in photos]
    dup = {s for s in slugs if slugs.count(s) > 1}
    if dup:
        sys.exit("Одинаковые имена файлов: " + ", ".join(sorted(dup)))
    unknown = [n for n in names if n not in photos]
    if unknown:
        sys.exit("Нет в PHOTOS: " + ", ".join(unknown))
    by_hand = [n for n in names if n not in files and not photos[n].get("p")]
    if by_hand:
        sys.exit("Эти фото не с Wikimedia: скачайте со страницы снимка и укажите «ключ=файл»: " + ", ".join(by_hand))
    done, failed, replaced = [], [], 0
    for key, p in photos.items():
        dst = os.path.join(OUT, slug(key) + ".webp"); there = os.path.exists(dst)
        box, pw, ph = part(p)
        story = for_story(key, photos, big); want = target(pw, ph, story)
        if not p.get("p") and key not in files:
            if not there:
                print("НЕТ ФАЙЛА:", key, "—", p.get("u")); failed.append(key)
            continue
        if names:
            todo = key in names
        elif there and "--all" not in args:
            todo = "--better" in args and max(want) > max(Image.open(dst).size) * 1.12
        else:
            todo = True
        if not todo:
            continue
        try:
            raw = os.path.expanduser(files[key]) if key in files else io.BytesIO(get(url(p, round(want[0] * p["w"] / pw))))
            im = ImageOps.exif_transpose(Image.open(raw)).convert("RGB")
            if abs(im.width / im.height / (p["w"] / p["h"]) - 1) > 0.02:
                raise ValueError(f"пропорции {im.width}x{im.height} не те, что в PHOTOS: {p['w']}x{p['h']}")
            if p.get("c"):
                im = im.crop(tuple(round(v * n) for v, n in zip(box, im.size * 2)))
        except Exception as e:  # noqa: BLE001
            print("НЕ ВЫШЛО:", key, "—", e, flush=True); failed.append(key); continue
        im.thumbnail(want, Image.LANCZOS)
        save(im, dst, 950 if key in big or story else 600)
        replaced += there; done.append(key)
        print(f"{slug(key)}.webp {im.width}x{im.height} {os.path.getsize(dst) // 1024} KB", flush=True)
        if key not in files:
            time.sleep(2)
    has = lambda d, key: os.path.exists(os.path.join(d, slug(key) + ".webp"))
    with ProcessPoolExecutor() as pool:
        list(pool.map(make_mid, [key for key in big if has(OUT, key) and (key in done or not has(MID, key))]))
    if replaced:
        bump_media()
    if done:
        sys.path.insert(0, os.path.join(ROOT, "tools"))
        from make_thumbs import update
        update(done)
    print(f"готово: фото {len(done)}, ошибок {len(failed)}, всего в PHOTOS {len(photos)}")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
