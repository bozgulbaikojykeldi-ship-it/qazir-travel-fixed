#!/usr/bin/env python3
"""Встроенные превью (WebP, base64) в src/thumbs.html — их видно сразу и без интернета.

Берёт фото из photos/<slug>.webp (их скачивает tools/fetch_photos.py; он же сам обновляет превью новых фото).
Размер: 420x280 для обложек городов и мест с историей, 180x320 для снимков «… (story)», 240x160 — для остальных.
Кадр: если у фото в PHOTOS есть поле f ("50% 30%"), при обрезке держим на виду эту часть снимка.

Запуск из папки проекта:
  python3 tools/make_thumbs.py                   только недостающие
  python3 tools/make_thumbs.py --all             все заново
  python3 tools/make_thumbs.py "Colosseum" ...   только эти ключи PHOTOS
"""
import base64, io, json, os, re, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
from fetch_photos import STORY, data, slug  # noqa: E402

THUMBS = os.path.join(ROOT, "src", "thumbs.html")
ROW = re.compile(r'^\s*("(?:[^"\\]|\\.)*"): "(data:image/webp;base64,[^"]*)",?$', re.M)


def focus(p):
    m = re.fullmatch(r"(\d+)% (\d+)%", p.get("f") or "")
    return (int(m[1]) / 100, int(m[2]) / 100) if m else (0.5, 0.5)


def thumb(path, size, f):
    im = Image.open(path).convert("RGB")
    tw, th = size
    k = max(tw / im.width, th / im.height)
    im = im.resize((max(tw, round(im.width * k)), max(th, round(im.height * k))), Image.LANCZOS)
    x, y = round((im.width - tw) * f[0]), round((im.height - th) * f[1])
    im = im.crop((x, y, x + tw, y + th))
    buf = io.BytesIO(); im.save(buf, "WEBP", quality=62 if tw > 300 else 58, method=6)
    return "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode()


def update(keys=(), redo_all=False):
    """Пересобирает превью для keys (и для всех, у которых их ещё нет). Порядок строк — как в PHOTOS."""
    photos, big = data()
    src = open(THUMBS, encoding="utf-8").read()
    head = src[:src.index("const THUMBS = {") + len("const THUMBS = {")]
    have = {json.loads(k): v for k, v in ROW.findall(src)}
    rows, made, missing = [], 0, []
    for key, p in photos.items():
        f = os.path.join(ROOT, "photos", slug(key) + ".webp")
        if redo_all or key in keys or key not in have:
            if os.path.exists(f):
                size = (180, 320) if key.endswith(STORY) else (420, 280) if key in big else (240, 160)
                have[key] = thumb(f, size, focus(p)); made += 1
            elif key not in have:
                missing.append(key); continue
        rows.append(f"{json.dumps(key, ensure_ascii=False)}: \"{have[key]}\"")
    open(THUMBS, "w", encoding="utf-8").write(head + "\n" + ",\n".join(rows) + "\n};\n</script>\n")
    print(f"превью: обновлено {made}, всего {len(rows)}; нет фото в photos/: {len(missing)} {missing[:8]}")


if __name__ == "__main__":
    update([a for a in sys.argv[1:] if not a.startswith("--")], "--all" in sys.argv)
