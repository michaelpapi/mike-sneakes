"""Turns raw images into the site's WebP files.

  intake/products/<id>.png  (cut-out, transparent)  → public/products/<id>.webp, max 1200px
  intake/posters/<name>.png (from scripts/posters.mjs) → public/posters/<name>.webp, cropped, 1200px wide
  then every public/products and public/posters image gets a small -sm.webp (420px)
     for the safe, the rail and the cards.

Run after adding pairs or re-rendering posters:  python3 scripts/images.py
Only files that are new or changed are redone.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PUB, INTAKE = ROOT / "public", ROOT / "intake"


def newer(src, out):
    return not out.exists() or out.stat().st_mtime < src.stat().st_mtime


def trim(im, threshold, pad):
    """Crop to what's really there (ignores faint shadows below the threshold), with padding."""
    box = im.getchannel("A").point(lambda a: 255 if a > threshold else 0).getbbox()
    if not box:
        return im
    l, t, r, b = box
    return im.crop((max(0, l - pad), max(0, t - pad), min(im.width, r + pad), min(im.height, b + pad)))


def product(src):
    out = PUB / "products" / (src.stem + ".webp")
    if not newer(src, out):
        return
    im = trim(Image.open(src).convert("RGBA"), 20, 12)
    im.thumbnail((1200, 1200), Image.LANCZOS)
    im.save(out, quality=84, method=6)
    print("made", out.relative_to(ROOT))


def poster(src):
    out = PUB / "posters" / (src.stem + ".webp")
    if not newer(src, out):
        return
    # The renderer's floor shadow is soft and wide; crop on the solid shoe, keep 70px of shadow.
    im = trim(Image.open(src).convert("RGBA"), 200, 70)
    im = im.resize((1200, round(im.height * 1200 / im.width)), Image.LANCZOS)
    im.save(out, quality=84, method=6)
    print("made", out.relative_to(ROOT))


def small(f):
    out = f.with_name(f.stem + "-sm.webp")
    if not newer(f, out):
        return
    im = Image.open(f).convert("RGBA")
    im.thumbnail((420, 420), Image.LANCZOS)
    im.save(out, quality=80, method=6)
    print("made", out.relative_to(ROOT))


if __name__ == "__main__":
    for f in sorted((INTAKE / "products").glob("*.png")):
        product(f)
    for f in sorted((INTAKE / "posters").glob("*.png")):
        poster(f)
    for folder in ("products", "posters"):
        for f in sorted((PUB / folder).glob("*.webp")):
            if not f.stem.endswith("-sm"):
                small(f)
    print("images up to date")
