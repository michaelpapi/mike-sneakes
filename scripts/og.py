# Link-preview images (1200x630): public/og/cover.jpg and public/og/<id>.jpg for every pair.
# Run after changing products or tones:  python3 scripts/og.py
# Uses the site's own fonts (static instances cut from the variable woff2 with fontTools).
import io
import json
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "public"
OUT = PUB / "og"
OUT.mkdir(exist_ok=True)
W, H = 1200, 630
site = json.loads((ROOT / "src/data/site.json").read_text())
data = json.loads((ROOT / "src/data/products.json").read_text())
COND = {"new": "NEW", "preloved": "PRE-LOVED", "custom": "CUSTOM"}
VAULT, PAPER, BRASS = (11, 11, 12), (243, 240, 233), (183, 150, 106)


def instance(path, **axes):
    """Static TTF bytes from a variable font, pinned at the given axes."""
    f = TTFont(path)
    if "fvar" in f:
        f = instantiateVariableFont(f, axes)
    f.flavor = None
    buf = io.BytesIO()
    f.save(buf)
    return buf.getvalue()


FONTS = PUB / "fonts"
_cache = {}


def font(kind, size):
    if kind not in _cache:
        _cache[kind] = {
            "wide": lambda: instance(FONTS / "archivo-var.woff2", wght=700, wdth=125),
            "bold": lambda: instance(FONTS / "archivo-var.woff2", wght=650, wdth=100),
            "body": lambda: instance(FONTS / "archivo-var.woff2", wght=450, wdth=100),
            "naira": lambda: instance(FONTS / "archivo-var-naira.woff2", wght=650, wdth=100),
            "serif": lambda: instance(FONTS / "instrument-italic.woff2"),
        }[kind]()
    return ImageFont.truetype(io.BytesIO(_cache[kind]), size)


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def caps(d, xy, text, size, fill, tracking=0.22, kind="wide"):
    """Letter-spaced capitals, like the site's .caps."""
    f = font(kind, size)
    x, y = xy
    for ch in text:
        d.text((x, y), ch, font=f, fill=fill)
        x += d.textlength(ch, font=f) + size * tracking
    return x


def wheel(d, cx, cy, r, colour, width=3):
    """The vault-wheel mark from Logo.astro, scaled to radius r."""
    s = r / 14.2
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=colour, width=width)
    d.ellipse([cx - 3.4 * s, cy - 3.4 * s, cx + 3.4 * s, cy + 3.4 * s], outline=colour, width=width)
    for (x1, y1, x2, y2), (kx, ky) in [((0, -3.4, 0, -10.8), (0, -11.4)), ((2.95, 1.7, 9.35, 5.4), (9.9, 5.7)), ((-2.95, 1.7, -9.35, 5.4), (-9.9, 5.7))]:
        d.line([cx + x1 * s, cy + y1 * s, cx + x2 * s, cy + y2 * s], fill=colour, width=width)
        d.ellipse([cx + kx * s - 1.5 * s, cy + ky * s - 1.5 * s, cx + kx * s + 1.5 * s, cy + ky * s + 1.5 * s], fill=colour)


def glow(size, centre, radius, colour, alpha):
    """Soft radial light, used as the room's lamp."""
    g = Image.new("L", size, 0)
    ImageDraw.Draw(g).ellipse([centre[0] - radius, centre[1] - radius, centre[0] + radius, centre[1] + radius], fill=alpha)
    g = g.filter(ImageFilter.GaussianBlur(radius * 0.45))
    layer = Image.new("RGB", size, colour)
    return layer, g


def shoe(path, box_w, box_h):
    """Cut-out shoe with its faint matte haze removed, scaled to fit the box."""
    im = Image.open(path).convert("RGBA")
    a = im.getchannel("A").point(lambda v: 0 if v < 70 else min(255, int((v - 70) * 255 / 150)))
    im.putalpha(a)
    im = im.crop(a.getbbox())
    im.thumbnail((box_w, box_h), Image.LANCZOS)
    return im


def floor_shadow(canvas, im, pos, strength=110):
    """Soft oval under the shoe, so it sits on the floor of the room."""
    w = int(im.width * 0.86)
    sh = Image.new("L", (w + 120, 120), 0)
    ImageDraw.Draw(sh).ellipse([60, 44, 60 + w, 76], fill=strength)
    sh = sh.filter(ImageFilter.GaussianBlur(16))
    black = Image.new("RGBA", sh.size, (0, 0, 0, 255))
    black.putalpha(sh)
    canvas.alpha_composite(black, (pos[0] + (im.width - w) // 2 - 60, pos[1] + im.height - 66))


def naira(n):
    return f"{n:,}"


def cover():
    im = Image.new("RGB", (W, H), VAULT)
    layer, mask = glow((W, H), (850, 300), 360, (58, 58, 62), 255)
    im.paste(layer, (0, 0), mask)
    im = im.convert("RGBA")
    s = shoe(PUB / "posters/dior.webp", 640, 380)
    pos = (870 - s.width // 2, 330 - s.height // 2)
    floor_shadow(im, s, pos, 160)
    im.alpha_composite(s, pos)
    d = ImageDraw.Draw(im)
    wheel(d, 92, 108, 30, PAPER, 3)
    caps(d, (72, 210), "MIKE'S", 58, PAPER, 0.08)
    caps(d, (72, 280), "SNEAKS", 58, PAPER, 0.08)
    d.text((72, 370), "Every pair, kept safe.", font=font("serif", 46), fill=(214, 209, 199))
    d.line([72, 452, 132, 452], fill=BRASS, width=3)
    caps(d, (72, 478), "NEW · PRE-LOVED · CUSTOM", 17, (180, 176, 168), 0.24)
    caps(d, (72, 512), "LAGOS · ORDER ON WHATSAPP", 17, (180, 176, 168), 0.24)
    im.convert("RGB").save(OUT / "cover.jpg", quality=86, optimize=True, progressive=True)


def product(p):
    bg = hex_rgb(p["tone"]["bg"])
    light_ink = p["tone"]["ink"] == "light"
    ink = PAPER if light_ink else (17, 17, 17)
    soft = (190, 186, 178) if light_ink else (88, 84, 78)
    im = Image.new("RGB", (W, H), bg)
    lamp = tuple(min(255, c + (26 if light_ink else 18)) for c in bg)
    layer, mask = glow((W, H), (830, 320), 330, lamp, 255)
    im.paste(layer, (0, 0), mask)
    im = im.convert("RGBA")
    s = shoe(PUB / f"products/{p['image']}.webp", 580, 390)
    pos = (850 - s.width // 2, 330 - s.height // 2)
    floor_shadow(im, s, pos, 150 if light_ink else 90)
    im.alpha_composite(s, pos)

    d = ImageDraw.Draw(im)
    wheel(d, 86, 82, 16, ink, 2)
    caps(d, (116, 72), "MIKE'S SNEAKS", 16, ink, 0.26)

    caps(d, (72, 196), " · ".join(x for x in [p["brand"].upper(), str(p.get("since", ""))] if x), 16, soft, 0.24)
    name = p["name"]
    nsize = 56
    while d.textlength(name, font=font("bold", nsize)) > 440 and nsize > 36:
        nsize -= 2
    d.text((72, 226), name, font=font("bold", nsize), fill=ink)
    d.text((72, 226 + nsize + 4), p["nickname"], font=font("serif", 52), fill=ink)

    y = 226 + nsize + 84
    x = 72
    tag = "PREORDER" if p.get("status") == "preorder" else COND.get(p["condition"], "")
    if tag:
        f = font("wide", 14)
        tw = sum(d.textlength(c, font=f) + 14 * 0.22 for c in tag)
        d.rounded_rectangle([x, y, x + tw + 26, y + 34], radius=17, outline=ink, width=2)
        caps(d, (x + 13, y + 9), tag, 14, ink, 0.22)

    py = H - 128
    d.text((72, py), "₦", font=font("naira", 44), fill=ink)
    d.text((72 + d.textlength("₦", font=font("naira", 44)) + 2, py), naira(p["price"]), font=font("bold", 44), fill=ink)
    d.line([72, H - 58, 112, H - 58], fill=BRASS, width=3)
    caps(d, (124, H - 66), "ORDER ON WHATSAPP", 14, soft, 0.24)
    im.convert("RGB").save(OUT / f"{p['id']}.jpg", quality=86, optimize=True, progressive=True)


if __name__ == "__main__":
    cover()
    for p in data["products"]:
        product(p)
    print(f"og: cover + {len(data['products'])} pairs → public/og/")
