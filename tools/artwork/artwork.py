#!/usr/bin/env python
"""Horizon welcome artwork — five original, dark cinematic mood covers.

Palette: near-black ink, burgundy / wine / blood, ember, tarnished bone.
No photographs, downloads, lime or old-brand references are used.

Outputs:
    public/artwork/cover-01.jpg  Midnight
    public/artwork/cover-02.jpg  Velvet
    public/artwork/cover-03.jpg  Ashes
    public/artwork/cover-04.jpg  Eclipse
    public/artwork/cover-05.jpg  Thorn
    tools/artwork/preview/covers-contact-sheet.jpg

Run from the project root:
    python tools/artwork/artwork.py                 # all five + contact sheet
    python tools/artwork/artwork.py --only cover-01
    python tools/artwork/artwork.py --sheet-only
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "artwork"
PREVIEW = ROOT / "tools" / "artwork" / "preview"
REPORTS = ROOT / "tools" / "artwork" / "reports"
FONTS = Path("C:/Windows/Fonts")

W = 1000
S = 2
HW = W * S

INK = (7, 6, 7)
BONE = (235, 225, 208)
BONE_DIM = (166, 153, 138)
ASH = (126, 118, 112)
BLOOD = (173, 28, 45)
BLOOD_HOT = (211, 46, 49)
WINE = (89, 14, 27)
EMBER = (224, 92, 56)

_FONTS: dict[tuple[str, int], ImageFont.FreeTypeFont] = {}


def F(name: str, size: int) -> ImageFont.FreeTypeFont:
    key = (name, int(size))
    if key not in _FONTS:
        _FONTS[key] = ImageFont.truetype(str(FONTS / name), int(size))
    return _FONTS[key]


def rgba(color, alpha=255):
    return (int(color[0]), int(color[1]), int(color[2]), int(alpha))


def mix(a, b, t):
    return tuple(a[i] * (1.0 - t) + b[i] * t for i in range(3))


def vgrad(stops, h=HW, w=HW) -> np.ndarray:
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)
    col = np.zeros((h, 3), dtype=np.float32)
    ps = [s[0] for s in stops]
    for c in range(3):
        col[:, c] = np.interp(ys, ps, [s[1][c] for s in stops])
    return np.repeat(col[:, None, :], w, axis=1).astype(np.float32)


def grid(h=HW, w=HW):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    return xx, yy


def radial(xx, yy, cx, cy, rx, ry=None, power=2.0):
    ry = rx if ry is None else ry
    d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
    return np.clip(1.0 - d, 0.0, 1.0) ** power


def add_light(arr, mask, color, strength=1.0):
    arr += mask[..., None] * (np.array(color, dtype=np.float32) * strength)
    return arr


def to_pil(arr) -> Image.Image:
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")


def from_pil(img: Image.Image) -> np.ndarray:
    return np.asarray(img.convert("RGB"), dtype=np.float32)


def overlay(base: Image.Image, layer: Image.Image) -> Image.Image:
    return Image.alpha_composite(base.convert("RGBA"), layer).convert("RGB")


def blank(size=HW) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im)


def blur(layer: Image.Image, radius: float) -> Image.Image:
    return layer.filter(ImageFilter.GaussianBlur(radius))


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def lowfreq(rows=36, cols=48, seed=1, size=W) -> np.ndarray:
    """Smooth normalised 0..1 fractal-ish noise at `size` × `size`."""
    rng = np.random.default_rng(seed)
    n = rng.standard_normal((rows, cols)).astype(np.float32)
    n = (n - n.min()) / max(1e-6, n.max() - n.min())
    im = Image.fromarray(np.clip(n * 255, 0, 255).astype(np.uint8), "L").resize((size, size), Image.Resampling.BICUBIC)
    arr = np.asarray(im, dtype=np.float32) / 255.0
    arr = (arr - arr.min()) / max(1e-6, arr.max() - arr.min())
    return arr


def draw_tracked(draw, x, baseline, text, font, fill, tracking=0.0, anchor="ls", shadow=None, so=(1.2, 1.8)):
    widths = [draw.textlength(ch, font=font) for ch in text]
    total = sum(widths) + tracking * max(0, len(text) - 1)
    if anchor[0] == "m":
        x -= total / 2.0
    elif anchor[0] == "r":
        x -= total
    cur = x
    for ch, w in zip(text, widths):
        if shadow:
            draw.text((cur + so[0], baseline + so[1]), ch, font=font, fill=shadow, anchor="ls")
        draw.text((cur, baseline), ch, font=font, fill=fill, anchor="ls")
        cur += w + tracking
    return total


# ---------------------------------------------------------------------------
# Shared Horizon lockup & typography
# ---------------------------------------------------------------------------
def small_emblem(draw: ImageDraw.ImageDraw, cx: float, cy: float, r: float = 10.5, color=BLOOD_HOT, bone=BONE):
    """Tiny broken-ring + F emblem used in the editorial lockups."""
    bbox = (cx - r, cy - r, cx + r, cy + r)
    draw.arc(bbox, 0, 118, fill=rgba(color, 255), width=2)
    draw.arc(bbox, 152, 299, fill=rgba(color, 255), width=2)
    draw.text((cx + 0.4, cy - 0.4), "H", font=F("georgiab.ttf", int(round(r * 1.48))), fill=rgba(bone, 255), anchor="mm")


def header(img: Image.Image, idx: str, meta: str = "HORIZON MOODS · 2026") -> Image.Image:
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    x, y = 62, 42
    small_emblem(d, x + 14, y + 14, 10.5)
    draw_tracked(d, x + 34, y + 21, "HORIZON", F("seguisb.ttf", 15), rgba(BONE, 245), tracking=6.4)
    draw_tracked(d, 938, 60, idx, F("segoeui.ttf", 12), rgba(BONE, 220), tracking=2.2, anchor="rs")
    draw_tracked(d, 938, 81, meta, F("segoeuisl.ttf", 11), rgba(BONE_DIM, 215), tracking=1.9, anchor="rs")
    return overlay(img, layer)


def bottom_block(img: Image.Image, kicker: str, title: str, side: str = "WELCOME SERIES") -> Image.Image:
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.rectangle((64, 838, 108, 841), fill=rgba((190, 42, 54), 245))
    draw_tracked(d, 64, 872, kicker, F("seguisb.ttf", 11), rgba((204, 187, 169), 240), tracking=3.2,
                 shadow=(5, 4, 5, 150))
    d.text((60, 944), title, font=F("georgiai.ttf", 62), fill=rgba(BONE, 252), anchor="ls",
           stroke_width=1, stroke_fill=(9, 7, 8, 200))
    draw_tracked(d, 938, 874, "A HORIZON MOOD", F("segoeuisl.ttf", 10), rgba((188, 168, 152), 220), tracking=2.4, anchor="rs")
    draw_tracked(d, 938, 942, side, F("consola.ttf", 10), rgba((158, 140, 128), 210), tracking=2.4, anchor="rs")
    return overlay(img, layer)


def finish_art(img: Image.Image, *, grain=3.0, chroma=0.55, vignette=0.38, shade_bottom=None,
               shade_top=None, shade_color=(5, 4, 5), shade_start=630, seed=1) -> Image.Image:
    if img.size == (W, W):
        small = img.convert("RGB")
    else:
        small = img.resize((W, W), Image.Resampling.LANCZOS).convert("RGB")
    arr = np.asarray(small, dtype=np.float32).copy()
    rng = np.random.default_rng(seed)
    arr += rng.standard_normal((W, W, 1)).astype(np.float32) * grain
    arr += rng.standard_normal((W, W, 3)).astype(np.float32) * chroma
    if vignette > 0:
        yy, xx = np.mgrid[0:W, 0:W].astype(np.float32)
        d = np.sqrt(((xx - W / 2) / (W * 0.72)) ** 2 + ((yy - W / 2) / (W * 0.72)) ** 2)
        arr *= (1.0 - vignette * np.clip(d, 0.0, 1.0) ** 2.2)[..., None]
    if shade_bottom is not None:
        t = np.clip((np.arange(W, dtype=np.float32) - shade_start) / max(1.0, 990.0 - shade_start), 0, 1) ** 1.55
        a = (t * shade_bottom)[:, None, None]
        arr = arr * (1 - a) + np.array(shade_color, dtype=np.float32) * a
    if shade_top is not None:
        t = np.clip((150.0 - np.arange(W, dtype=np.float32)) / 150.0, 0, 1) ** 1.4
        a = (t * shade_top)[:, None, None]
        arr = arr * (1 - a) + np.array(shade_color, dtype=np.float32) * a
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")


# ---------------------------------------------------------------------------
# 01 — MIDNIGHT (rain-slicked city canyon, lone walker, dull blood moon)
# ---------------------------------------------------------------------------
def cover_midnight() -> Image.Image:
    rng = np.random.default_rng(101)
    XX, YY = grid()
    x = XX / S
    y = YY / S
    stops = [
        (0.00, (5, 5, 8)), (0.28, (9, 7, 11)), (0.48, (22, 10, 14)),
        (0.60, (54, 13, 20)), (0.648, (94, 20, 27)), (0.672, (24, 9, 13)),
        (0.80, (11, 7, 10)), (1.00, (5, 4, 6)),
    ]
    art = vgrad(stops)
    art = add_light(art, radial(XX, YY, 530 * S, 630 * S, 650 * S, 150 * S, 2.0), (146, 30, 40), 0.56)
    art = add_light(art, radial(XX, YY, 684 * S, 258 * S, 265 * S, 250 * S, 2.1), (142, 28, 40), 0.42)
    # fog bank at the end of the street
    fog = lowfreq(22, 64, seed=111, size=HW)
    band = np.exp(-((y - 646.0) / 62.0) ** 2) * 0.78 + np.exp(-((y - 720.0) / 120.0) ** 2) * 0.22
    art = add_light(art, fog * band, (112, 40, 44), 0.34)

    base = to_pil(art).convert("RGBA")

    # --- dull blood moon, veiled by haze --------------------------------------
    moon = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    md = ImageDraw.Draw(moon)
    cx, cy, r = 684.0, 258.0, 104.0
    md.ellipse(((cx - r) * S, (cy - r) * S, (cx + r) * S, (cy + r) * S), fill=rgba((128, 35, 44), 228))
    md.ellipse(((cx - r + 18) * S, (cy - r + 22) * S, (cx + r - 4) * S, (cy + r - 2) * S), fill=rgba((85, 20, 28), 130))
    moon = moon.filter(ImageFilter.GaussianBlur(2.2 * S))
    base = Image.alpha_composite(base, moon)
    veil = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    vd = ImageDraw.Draw(veil)
    for k in range(6):
        yy0 = 250 + k * 13
        vd.ellipse(((560 - k * 10) * S, yy0 * S, (800 + k * 8) * S, (yy0 + 58) * S), fill=(18, 8, 11, 120))
    base = Image.alpha_composite(base, veil.filter(ImageFilter.GaussianBlur(14 * S)))

    # --- distant skyline -------------------------------------------------------
    far, fd = Image.new("RGBA", (HW, HW), (0, 0, 0, 0)), ImageDraw.Draw(Image.new("RGBA", (HW, HW)))
    far, fd = blank()
    fx = 0.0
    while fx < 1000:
        w = float(rng.uniform(14, 36))
        h = float(rng.uniform(18, 55))
        fd.rectangle((fx * S, (655 - h) * S, (fx + w) * S, 670 * S), fill=rgba((20, 10, 14), 255))
        if rng.random() < 0.35:
            fd.rectangle(((fx + w * 0.4) * S, (655 - h - rng.uniform(5, 18)) * S, (fx + w * 0.52) * S, (655 - h) * S),
                         fill=rgba((20, 10, 14), 255))
        for _ in range(int(w * h / 150)):
            if rng.random() < 0.45:
                lx = fx + rng.uniform(2, max(3, w - 3))
                ly = 655 - rng.uniform(3, h - 3)
                fd.rectangle((lx * S, ly * S, (lx + 1.6) * S, (ly + 2.2) * S),
                             fill=rgba(rng.choice([(150, 126, 108), (138, 44, 48), (167, 145, 123)]), int(rng.uniform(45, 125))))
        fx += w + rng.uniform(0, 6)
    base = Image.alpha_composite(base, blur(far, 1.0 * S))

    # --- near canyon towers ----------------------------------------------------
    towers, td = blank()

    def tower(x0, x1, top, color, seed, windows=True, crown="flat"):
        r = np.random.default_rng(seed)
        td.rectangle((x0 * S, top * S, x1 * S, 686 * S), fill=rgba(color, 255))
        # inner-facing wine rim light (toward the vanishing point at x=520)
        if x1 < 520:
            td.rectangle(((x1 - 2.0) * S, top * S, x1 * S, 686 * S), fill=rgba((92, 26, 34), 110))
        elif x0 > 520:
            td.rectangle((x0 * S, top * S, (x0 + 2.0) * S, 686 * S), fill=rgba((92, 26, 34), 110))
        if crown == "spire":
            td.line(((x0 + (x1 - x0) * 0.5) * S, top * S, (x0 + (x1 - x0) * 0.5 + 2) * S, (top - 46) * S),
                    fill=rgba(color, 255), width=4 * S)
            td.ellipse(((x0 + (x1 - x0) * 0.5 - 2) * S, (top - 50) * S, (x0 + (x1 - x0) * 0.5 + 6) * S, (top - 42) * S),
                       fill=rgba((196, 54, 55), 230))
        elif crown == "tank":
            mx = x0 + (x1 - x0) * 0.5
            td.rectangle(((mx - 9) * S, (top - 18) * S, (mx + 9) * S, top * S), fill=rgba(color, 255))
            td.polygon([((mx - 13) * S, (top - 18) * S), (mx * S, (top - 30) * S), ((mx + 13) * S, (top - 18) * S)],
                       fill=rgba(color, 255))
            td.line(((mx - 14) * S, (top - 2) * S, (mx + 14) * S, (top - 2) * S), fill=rgba((40, 17, 20), 255), width=2 * S)
        if windows:
            cols = max(2, int((x1 - x0) / 22))
            rows = max(3, int((686 - top) / 26))
            for cx_i in range(cols):
                for ry in range(rows):
                    if r.random() < 0.19:
                        wx = x0 + 10 + cx_i * ((x1 - x0 - 18) / max(1, cols - 1)) if cols > 1 else x0 + (x1 - x0) / 2
                        wy = top + 16 + ry * ((676 - top) / max(1, rows))
                        ww = r.uniform(2.2, 4.6)
                        hh = r.uniform(3.2, 6.8)
                        col = r.choice([(177, 154, 131), (148, 126, 110), (153, 44, 49), (115, 34, 41), (187, 166, 141)])
                        a = int(r.uniform(35, 155)) if col[0] > 160 else int(r.uniform(45, 145))
                        td.rectangle((wx * S, wy * S, (wx + ww) * S, (wy + hh) * S), fill=rgba(col, a))

    tower(0, 92, 382, (8, 6, 8), 1, crown="tank")
    tower(94, 158, 305, (9, 6, 9), 2, crown="spire")
    tower(160, 236, 420, (7, 6, 8), 3)
    tower(238, 300, 486, (8, 6, 8), 4, crown="tank")
    tower(302, 358, 526, (9, 7, 9), 5)
    tower(360, 410, 566, (10, 7, 9), 6)
    tower(568, 614, 570, (10, 7, 9), 7)
    tower(616, 670, 534, (9, 7, 9), 8, crown="tank")
    tower(672, 732, 478, (8, 6, 8), 9)
    tower(734, 800, 426, (9, 6, 8), 10, crown="spire")
    tower(802, 880, 356, (8, 6, 8), 11, crown="tank")
    tower(882, 948, 402, (9, 6, 9), 12)
    tower(950, 1000, 330, (8, 6, 8), 13, crown="spire")
    base = Image.alpha_composite(base, towers)
    # light fog over tower bases
    haze = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    hd = ImageDraw.Draw(haze)
    for k in range(5):
        hd.ellipse((( -80 + k * 30) * S, 566 * S, (1080 - k * 20) * S, 700 * S), fill=(88, 30, 36, 46))
    base = Image.alpha_composite(base, haze.filter(ImageFilter.GaussianBlur(34 * S)))

    # --- wet street: reflections, lane lines, puddles --------------------------
    wet = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    wd = ImageDraw.Draw(wet)
    for k in range(28):
        yy0 = 668 + k * 12
        p = (yy0 - 668) / 332.0
        cxr = 520 + 26 * math.sin(k * 0.8) + rng.uniform(-16, 16)
        half = 24 + 150 * p ** 1.25 * (0.65 + 0.35 * math.sin(k * 0.9 + 1.3))
        col = mix((178, 48, 46), (93, 31, 46), min(1.0, p * 1.2))
        wd.rounded_rectangle(((cxr - half) * S, yy0 * S, (cxr + half) * S, (yy0 + 3.5 + 3 * p) * S),
                             radius=4 * S, fill=rgba(col, int(82 - 40 * p + rng.uniform(-12, 12))))
    for k in range(18):
        lx = rng.uniform(0, 1000)
        ly = rng.uniform(690, 980)
        ww = rng.uniform(18, 90)
        wd.rounded_rectangle((lx * S, ly * S, (lx + ww) * S, (ly + rng.uniform(1.5, 3.0)) * S),
                             radius=2 * S, fill=rgba(rng.choice([(157, 138, 120), (129, 35, 44), (81, 28, 37)]), int(rng.uniform(18, 58))))
    base = Image.alpha_composite(base, blur(wet, 7.5 * S))
    base = Image.alpha_composite(base, wet)
    lanes = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    ld = ImageDraw.Draw(lanes)
    for bx in (-80, 160, 880, 1110):
        ld.line((520 * S, 660 * S, bx * S, 1000 * S), fill=rgba((140, 122, 108), 38), width=2 * S)
    ld.line((496 * S, 660 * S, 300 * S, 1000 * S), fill=rgba((125, 32, 42), 55), width=2 * S)
    ld.line((544 * S, 660 * S, 720 * S, 1000 * S), fill=rgba((125, 32, 42), 55), width=2 * S)
    base = Image.alpha_composite(base, lanes)

    # --- lone walker with umbrella, backlit -----------------------------------
    fig = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    fdd = ImageDraw.Draw(fig)
    fx, feet = 548.0, 802.0
    # reflection
    refl = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    rd = ImageDraw.Draw(refl)
    rd.ellipse(((fx - 27) * S, (feet + 2) * S, (fx + 31) * S, (feet + 96) * S), fill=(5, 4, 5, 130))
    rd.ellipse(((fx - 13) * S, 708 * S, (fx + 19) * S, (feet + 72) * S), fill=(96, 26, 32, 55))
    base = Image.alpha_composite(base, refl.filter(ImageFilter.GaussianBlur(7 * S)))
    # legs
    fdd.line(((fx - 8) * S, 762 * S, (fx - 13) * S, feet * S), fill=rgba((5, 4, 5), 255), width=9 * S)
    fdd.line(((fx + 5) * S, 762 * S, (fx + 11) * S, feet * S), fill=rgba((5, 4, 5), 255), width=9 * S)
    # long coat
    fdd.polygon([((fx - 15) * S, 708 * S), ((fx + 14) * S, 708 * S), ((fx + 23) * S, 756 * S),
                 ((fx + 12) * S, 776 * S), ((fx - 12) * S, 776 * S), ((fx - 24) * S, 756 * S)], fill=rgba((5, 4, 5), 255))
    # rim light on the side facing the glow
    fdd.line(((fx + 14) * S, 711 * S, (fx + 22) * S, 755 * S), fill=rgba((118, 38, 42), 140), width=2 * S)
    # head
    fdd.ellipse(((fx - 9) * S, 687 * S, (fx + 9) * S, 707 * S), fill=rgba((6, 5, 6), 255))
    # umbrella dome + shaft
    fdd.pieslice(((fx - 38) * S, 666 * S, (fx + 40) * S, 730 * S), 180, 360, fill=rgba((5, 4, 5), 255))
    fdd.line(((fx + 1) * S, 676 * S, (fx + 1) * S, 694 * S), fill=rgba((5, 4, 5), 255), width=4 * S)
    fdd.line(((fx - 36) * S, 698 * S, (fx + 38) * S, 698 * S), fill=rgba((5, 4, 5), 255), width=3 * S)
    fdd.arc(((fx - 37) * S, 667 * S, (fx + 39) * S, 729 * S), 205, 318, fill=rgba((109, 43, 48), 135), width=2 * S)
    base = Image.alpha_composite(base, fig)
    # puddle ripple under the walker
    rip = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    rp = ImageDraw.Draw(rip)
    for k in range(4):
        rx = 34 + k * 27
        rp.ellipse(((fx - rx) * S, (feet - 4 + k * 3) * S, (fx + rx) * S, (feet + 16 + k * 6) * S),
                   outline=rgba((150, 56, 58), int(58 - k * 10)), width=2 * S)
    base = Image.alpha_composite(base, blur(rip, 1.2 * S))

    # --- rain ------------------------------------------------------------------
    rain = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rain)
    for _ in range(520):
        sx = float(rng.uniform(-40, 1040))
        sy = float(rng.uniform(0, 1010))
        ln = float(rng.uniform(12, 44))
        dx = -ln * 0.2
        col = mix((199, 185, 170), (160, 120, 120), rng.random())
        rd.line((sx * S, sy * S, (sx + dx) * S, (sy + ln) * S), fill=rgba(col, int(rng.uniform(12, 46))), width=int(rng.choice([1, 1, 1, 2])))
    for _ in range(22):
        sx = float(rng.uniform(0, 1000))
        sy = float(rng.uniform(0, 950))
        rd.line((sx * S, sy * S, (sx - 7) * S, (sy + 34) * S), fill=rgba((210, 190, 172), 34), width=3 * S)
    base = Image.alpha_composite(base, rain)

    art = finish_art(base, grain=3.2, chroma=0.55, vignette=0.42, shade_bottom=0.9,
                     shade_color=(5, 4, 5), shade_start=640, seed=1101)
    art = header(art, "01 / 05")
    art = bottom_block(art, "01 · НОЧЬ · МОКРЫЙ АСФАЛЬТ", "Midnight")
    return art


# ---------------------------------------------------------------------------
# 02 — VELVET (black cherry velvet folds, dim silk sheen, dust motes)
# ---------------------------------------------------------------------------
def cover_velvet() -> Image.Image:
    yy, xx = np.mgrid[0:W, 0:W].astype(np.float32)
    x = (xx + 0.5) / W
    y = (yy + 0.5) / W
    rng = np.random.default_rng(202)
    # drape coordinates: folds lean diagonally across the frame
    ang = 0.68
    u = x * math.cos(ang) + y * math.sin(ang)
    v = -x * math.sin(ang) + y * math.cos(ang)
    warp = 0.085 * np.sin(2 * math.pi * (v * 1.2 + 0.08)) + 0.032 * np.sin(2 * math.pi * (v * 2.8 + 0.31))
    f1 = np.sin(2 * math.pi * (u * 4.5 + warp + 0.14 * np.sin(2 * math.pi * (v * 0.7 + 0.2))))
    f2 = np.sin(2 * math.pi * (u * 9.2 - 0.55 * warp + 0.37))
    f3 = np.sin(2 * math.pi * (u * 17.5 + 1.4 * warp + 0.1))
    val = 0.5 + 0.5 * f1
    val = np.clip(val + 0.16 * f2 + 0.05 * f3, 0.0, 1.0)
    val = 1.0 - (1.0 - val) ** 1.7
    # light comes from upper-left / centre, falls off to the right and bottom
    key = 0.19 + 0.74 * np.exp(-(((x - 0.36) / 0.60) ** 2 + ((y - 0.32) / 0.60) ** 2))
    key *= 1.02 - 0.2 * y
    key *= 1.0 - 0.42 * smoothstep(0.52, 1.0, x)
    k1 = np.array((6, 4, 5), dtype=np.float32)
    k2 = np.array((28, 6, 10), dtype=np.float32)
    k3 = np.array((68, 14, 21), dtype=np.float32)
    k4 = np.array((112, 35, 42), dtype=np.float32)
    k5 = np.array((178, 112, 106), dtype=np.float32)
    col = np.zeros((W, W, 3), dtype=np.float32)
    for c in range(3):
        col[..., c] = np.interp(val, [0.0, 0.36, 0.62, 0.82, 0.94, 1.0], [k1[c], k2[c], k3[c], k4[c], k5[c] * 0.82, k5[c]])
    col *= key[..., None]
    # crisp sheen along the crest of each fold
    sheen = np.exp(-((val - 0.915) / 0.052) ** 2) * (0.25 + 0.65 * np.clip(key, 0, 1.2))
    col += sheen[..., None] * np.array((38, 14, 14), dtype=np.float32)
    # soft inner warm bounce from the lower centre-left
    bounce = radial(xx, yy, 270, 690, 380, 320, 2.0) * (0.35 + 0.65 * val)
    col += bounce[..., None] * np.array((24, 7, 9), dtype=np.float32)
    # velvet fibre: fine streaked grain following the folds
    fibre = rng.standard_normal((W, W)).astype(np.float32)
    fibre = np.asarray(Image.fromarray(np.clip(128 + fibre * 38, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(0.55)), dtype=np.float32) - 128.0
    col += fibre[..., None] * 0.065 * (0.4 + 0.6 * val)[..., None]
    arr = np.clip(col, 0, 255).astype(np.float32)
    im = Image.fromarray(arr.astype(np.uint8), "RGB").convert("RGBA")
    # dust motes / tiny glints suspended in the dark
    motes = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    md = ImageDraw.Draw(motes)
    for _ in range(64):
        mx, my = float(rng.uniform(30, 970)), float(rng.uniform(30, 900))
        rr = float(rng.uniform(0.5, 1.8))
        md.ellipse((mx - rr, my - rr, mx + rr, my + rr), fill=rgba(mix((214, 176, 156), (154, 67, 66), rng.random()), int(rng.uniform(35, 120))))
    im = Image.alpha_composite(im, blur(motes, 0.5))
    im = Image.alpha_composite(im, motes)
    # a dark velvet curtain edge / deep shadow sweeping the lower-right corner
    arr2 = from_pil(im.convert("RGB"))
    shadow = smoothstep(0.58, 1.05, x * 0.7 + y * 0.55)
    arr2 *= (1.0 - 0.68 * shadow)[..., None]
    im = to_pil(arr2)
    im = finish_art(im, grain=3.1, chroma=0.45, vignette=0.56, shade_bottom=0.78,
                    shade_color=(5, 4, 5), shade_start=690, seed=2202)
    im = header(im, "02 / 05")
    im = bottom_block(im, "02 · БАРХАТ · ВИНО И ТЕНЬ", "Velvet")
    return im


# ---------------------------------------------------------------------------
# 03 — ASHES (charred ground, glowing ember fissures, falling ash)
# ---------------------------------------------------------------------------
def cover_ashes() -> Image.Image:
    rng = np.random.default_rng(303)
    XX, YY = grid()
    x = XX / S
    y = YY / S
    stops = [(0.00, (6, 6, 7)), (0.40, (11, 10, 11)), (0.72, (23, 13, 14)), (0.90, (36, 13, 12)), (1.00, (9, 6, 6))]
    art = vgrad(stops)
    art = add_light(art, radial(XX, YY, 510 * S, 770 * S, 460 * S, 310 * S, 2.0), (116, 30, 18), 0.5)
    art = add_light(art, radial(XX, YY, 500 * S, 330 * S, 430 * S, 280 * S, 2.3), (44, 34, 36), 0.35)
    # mottled char / ash texture (two octaves)
    n1 = lowfreq(40, 46, seed=311, size=HW)
    n2 = lowfreq(110, 140, seed=312, size=HW)
    tex = (n1 * 0.68 + n2 * 0.32 - 0.5)
    art += tex[..., None] * np.array((32, 27, 25), dtype=np.float32)
    # smoke veils
    nx, ny = XX / S, YY / S
    smoke = lowfreq(18, 36, seed=313, size=HW)
    veil = np.exp(-((ny - 500) / 290) ** 2) * np.clip(smoke * 1.4 - 0.35, 0, 1)
    art = art * (1 - 0.48 * veil[..., None]) + np.array((62, 48, 46), dtype=np.float32) * 0.48 * veil[..., None]

    base = to_pil(art).convert("RGBA")

    # --- ember fissures --------------------------------------------------------
    lines: list[tuple[list[tuple[float, float]], float]] = []

    def grow(px, py, angle, length, width, depth, seed):
        r = np.random.default_rng(seed)
        pts = [(px, py)]
        steps = max(3, int(length / 11.0))
        a = angle
        for i in range(steps):
            a += r.normal(0, 0.17) + 0.055 * math.sin(i * 0.7 + seed * 0.9)
            px += math.cos(a) * 11.0
            py += math.sin(a) * 11.0
            pts.append((px, py))
            if depth > 0 and i > 2 and r.random() < 0.16:
                grow(px, py, a + r.choice([-1, 1]) * r.uniform(0.55, 1.05),
                     length * r.uniform(0.32, 0.52), width * 0.55, depth - 1, seed * 7 + i + 3)
        lines.append((pts, width))

    grow(500, 958, -1.43, 590, 12.5, 2, 31)
    grow(660, 970, -1.78, 430, 8.5, 2, 37)
    grow(350, 965, -1.12, 385, 8.0, 1, 41)
    grow(800, 940, -2.28, 250, 5.2, 1, 43)

    glow_l = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow_l)
    deep = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    dd = ImageDraw.Draw(deep)
    hot = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    hd = ImageDraw.Draw(hot)
    for pts, w in lines:
        p2 = [(px * S, py * S) for px, py in pts]
        gd.line(p2, fill=(255, 104, 52, 150), width=int(w * 2.8 * S), joint="curve")
        dd.line(p2, fill=(54, 18, 13, 255), width=int(w * 1.35 * S), joint="curve")
        dd.line(p2, fill=(166, 48, 26, 255), width=int(max(2.0, w * 0.78) * S), joint="curve")
        hd.line(p2, fill=(255, 160, 96, 235), width=int(max(1.1, w * 0.28) * S), joint="curve")
    garr = np.asarray(blur(glow_l, 15 * S), dtype=np.float32)
    base = Image.alpha_composite(base, deep)
    base = Image.alpha_composite(base, blur(hot, 2.2 * S))
    base = Image.alpha_composite(base, hot)
    b_arr = from_pil(base)
    b_arr = add_light(b_arr, garr[..., 3] / 255.0, (255, 96, 48), 0.74)
    base = to_pil(b_arr).convert("RGBA")

    # --- embers and sparks ------------------------------------------------------
    embers = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    ed = ImageDraw.Draw(embers)
    pool = []
    for pts, w in lines:
        pool.extend(pts)
    for _ in range(190):
        if rng.random() < 0.62 and pool:
            px, py = pool[int(rng.integers(0, len(pool)))]
            px += rng.normal(0, 24)
            py += rng.normal(0, 18) - rng.uniform(0, 40)
        else:
            px, py = rng.uniform(150, 860), rng.uniform(120, 900)
        rr = float(rng.uniform(0.6, 2.6)) * (1.0 if rng.random() < 0.86 else 1.9)
        col = mix((255, 178, 104), (234, 72, 42), rng.random() ** 1.4)
        ed.ellipse(((px - rr) * S, (py - rr) * S, (px + rr) * S, (py + rr) * S), fill=rgba(col, int(rng.uniform(90, 245))))
    eg = np.asarray(blur(embers, 6.5 * S), dtype=np.float32)[..., 3] / 255.0
    b_arr = from_pil(base)
    b_arr = add_light(b_arr, eg, (255, 100, 55), 0.6)
    base = to_pil(b_arr).convert("RGBA")
    base = Image.alpha_composite(base, embers)

    # --- drifting ash flakes -----------------------------------------------------
    flakes = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    fd = ImageDraw.Draw(flakes)
    for _ in range(210):
        px, py = float(rng.uniform(0, 1000)), float(rng.uniform(0, 1000))
        ln = float(rng.uniform(2, 7))
        wd = float(rng.uniform(0.8, 2.0))
        col = mix((168, 158, 148), (84, 78, 76), rng.random())
        fd.line((px * S, py * S, (px + ln * 0.55) * S, (py - ln) * S), fill=rgba(col, int(rng.uniform(25, 105))), width=max(1, int(wd * S)))
    base = Image.alpha_composite(base, flakes)

    art = finish_art(base, grain=3.3, chroma=0.55, vignette=0.46, shade_bottom=0.88,
                     shade_color=(5, 4, 5), shade_start=690, seed=3303)
    art = header(art, "03 / 05")
    art = bottom_block(art, "03 · ПЕПЕЛ · УГЛИ ЕЩЁ ЖИВЫ", "Ashes")
    return art


# ---------------------------------------------------------------------------
# 04 — ECLIPSE (black sun, blood corona, bone crescent, smoke and ridge)
# ---------------------------------------------------------------------------
def cover_eclipse() -> Image.Image:
    rng = np.random.default_rng(404)
    yy, xx = np.mgrid[0:W, 0:W].astype(np.float32)
    stops = [(0.00, (4, 4, 6)), (0.42, (8, 6, 8)), (0.72, (16, 7, 10)), (1.00, (5, 4, 5))]
    art = vgrad(stops, h=W, w=W)
    cx, cy, R = 505.0, 452.0, 236.0
    dx, dy = xx - cx, yy - cy
    r = np.sqrt(dx * dx + dy * dy)
    th = np.arctan2(dy, dx)

    def angdiff(a, b):
        return np.arctan2(np.sin(a - b), np.cos(a - b))

    # base warm glow behind the corona
    art = add_light(art, radial(xx, yy, cx, cy, 490, 490, 2.2), (74, 12, 20), 0.5)
    # subtle sky structure
    sky = lowfreq(34, 44, seed=412, size=W)
    art *= (0.82 + 0.36 * sky)[..., None]
    # stars
    sl = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sl)
    for _ in range(170):
        sx, sy = float(rng.uniform(0, W)), float(rng.uniform(0, 760))
        rr = float(rng.uniform(0.3, 1.1) ** 1.7) + 0.25
        b = float(rng.uniform(0.2, 1.0))
        sd.ellipse((sx - rr, sy - rr, sx + rr, sy + rr), fill=rgba(mix((200, 207, 224), (238, 220, 196), rng.random()), int(28 + 145 * b)))
    sl2 = sl.filter(ImageFilter.GaussianBlur(3.2))
    art = np.clip(from_pil(overlay(to_pil(art), sl2)) * 0.36 + from_pil(overlay(to_pil(art), sl2)) * 0.64, 0, 255)
    art = from_pil(overlay(to_pil(art), sl))

    outside = r >= R
    ring = np.exp(-((r - R) / 3.1) ** 2)
    glow_near = np.exp(-np.maximum(r - R, 0) / 46.0) * outside
    glow_far = np.exp(-np.maximum(r - R, 0) / 160.0) * outside
    s1 = 0.52 + 0.48 * (0.5 + 0.5 * np.sin(th * 19 + 1.45 * np.sin(th * 4 + 0.7) + 0.011 * r)) ** 2
    s2 = 0.62 + 0.38 * (0.5 + 0.5 * np.sin(th * 7 + 1.8 + 0.022 * r))
    asym = 0.68 + 0.62 * np.clip(np.cos(th - 2.25), 0, 1) ** 1.2
    corona = (ring[..., None] * np.array((255, 150, 108), dtype=np.float32) * 1.05
              + (glow_near * asym * s1)[..., None] * np.array((220, 58, 48), dtype=np.float32) * 0.96
              + (glow_far * asym * s2)[..., None] * np.array((120, 20, 31), dtype=np.float32) * 0.86)
    art = np.clip(art + corona, 0, 255)

    # tarnished-bone crescent on the upper-left limb
    bone_mask = np.exp(-(angdiff(th, -2.28) / 0.39) ** 2) * np.exp(-((r - R) / 2.5) ** 2)
    art = np.clip(art + bone_mask[..., None] * np.array((246, 228, 202), dtype=np.float32) * 1.05, 0, 255)
    # second, thinner bone glint on the opposite limb
    bone2 = np.exp(-(angdiff(th, 0.86) / 0.24) ** 2) * np.exp(-((r - R - 1.5) / 1.8) ** 2)
    art = np.clip(art + bone2[..., None] * np.array((244, 198, 160), dtype=np.float32) * 0.55, 0, 255)

    # occulting disc: near-black with a faint wine penumbra inside its rim
    disc = np.clip((R - r) / 2.2, 0.0, 1.0)
    disc_col = np.array((5, 4, 5), dtype=np.float32) + np.exp(-((r - (R - 20)) / 14.0) ** 2)[..., None] * np.array((48, 10, 15), dtype=np.float32)
    art = art * (1 - disc[..., None]) + disc_col * disc[..., None]
    # faint mottled surface + edge darkening
    mott = lowfreq(24, 30, seed=414, size=W)
    art += (mott - 0.5)[..., None] * disc[..., None] * np.array((20, 12, 12), dtype=np.float32)

    # --- smoke drifting across the lower limb and foreground -------------------
    sm1 = lowfreq(16, 40, seed=416, size=W)
    sm2 = lowfreq(22, 70, seed=417, size=W)
    t = np.arange(W, dtype=np.float32)[:, None] / W
    band1 = np.exp(-((t - 0.68 - 0.055 * (sm2 - 0.5)) / 0.085) ** 2)
    cloud = np.clip((sm1 * 1.45 - 0.34), 0, 1) * band1
    art = art * (1 - 0.7 * cloud[..., None]) + np.array((13, 8, 10), dtype=np.float32) * 0.7 * cloud[..., None]
    # warm rim where the smoke catches the corona
    art += (cloud * np.exp(-((r - R) / 110.0) ** 2) * 0.55)[..., None] * np.array((126, 34, 34), dtype=np.float32)

    im = to_pil(art)
    # ridge silhouette at the bottom + a couple of bare trees
    ov = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    ridge = [(0, 888), (55, 872), (110, 882), (170, 858), (235, 880), (300, 866), (360, 890), (430, 878),
             (500, 900), (570, 884), (640, 894), (710, 870), (780, 884), (850, 862), (920, 878), (1000, 856)]
    od.polygon(ridge + [(1000, 1000), (0, 1000)], fill=(5, 4, 5, 255))
    od.line(ridge, fill=(92, 22, 28, 120), width=2, joint="curve")
    # a distant twisted tree on the ridge, right of centre
    def tree(tx, base_y, h, seed):
        rr = np.random.default_rng(seed)
        def limb(px, py, ang, ln, w, d):
            pts = [(px, py)]
            a = ang
            for i in range(max(2, int(ln / 14))):
                a += rr.normal(0, 0.22)
                px += math.cos(a) * 14
                py += math.sin(a) * 14
                pts.append((px, py))
            od.line([(p[0], p[1]) for p in pts], fill=(4, 4, 5, 255), width=max(1, int(w)))
            if d > 0:
                for k in range(2):
                    limb(px, py, a + rr.uniform(-0.9, 0.9), ln * rr.uniform(0.45, 0.7), w * 0.62, d - 1)
        limb(tx, base_y, -math.pi / 2 + 0.15, h, 5, 3)
    tree(820, 871, 96, 77)
    tree(112, 878, 58, 78)
    im = Image.alpha_composite(im.convert("RGBA"), blur(ov, 0.5)).convert("RGB")

    im = finish_art(im, grain=2.9, chroma=0.5, vignette=0.4, shade_bottom=0.88,
                    shade_color=(5, 4, 5), shade_start=650, seed=4404)
    im = header(im, "04 / 05")
    im = bottom_block(im, "04 · ЗАТМЕНИЕ · КРОВЬ НА ЛУНЕ", "Eclipse")
    return im


# ---------------------------------------------------------------------------
# 05 — THORN (crown of thorns around a tarnished wine moon, bone tips)
# ---------------------------------------------------------------------------
def _catmull(ctrl, n_per=22, close=False):
    P = [ctrl[0]] + list(ctrl) + [ctrl[-1]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0.0, 1.0, n_per, endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append((
                0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
                0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
            ))
    out.append(ctrl[-1])
    return out


def _bramble(layer: Image.Image, ctrl, *, width=13.0, seed=1, thorn_every=6, thorn_len=32.0,
             bone_prob=0.38, light_from=(-1.0, -0.75)):
    """Draw a dark thorny bramble along a smooth curve, with a few bone-tipped thorns."""
    rng = np.random.default_rng(seed)
    d = ImageDraw.Draw(layer)
    pts = _catmull(ctrl, 24)
    p2 = [(px * S, py * S) for px, py in pts]
    # dark body + subtle wine edge highlight
    d.line(p2, fill=rgba((5, 4, 5), 255), width=int(width * S), joint="curve")
    d.line(p2, fill=rgba((24, 10, 12), 255), width=int(width * 0.52 * S), joint="curve")
    # soft rim light on the side facing the moon
    lx, ly = light_from
    offs = []
    for i, (px, py) in enumerate(pts):
        x0, y0 = pts[max(0, i - 1)]
        x1, y1 = pts[min(len(pts) - 1, i + 1)]
        tx, ty = x1 - x0, y1 - y0
        ln = max(1e-6, math.hypot(tx, ty))
        nx, ny = -ty / ln, tx / ln
        if nx * lx + ny * ly < 0:
            nx, ny = -nx, -ny
        offs.append((px + nx * width * 0.43, py + ny * width * 0.43))
    d.line([(px * S, py * S) for px, py in offs], fill=rgba((106, 36, 40), 95), width=int(max(2.0, width * 0.16) * S), joint="curve")

    # thorns
    n = len(pts)
    for i in range(6, n - 4, thorn_every):
        px, py = pts[i]
        x0, y0 = pts[i - 2]
        x1, y1 = pts[min(n - 1, i + 2)]
        tx, ty = x1 - x0, y1 - y0
        ln = max(1e-6, math.hypot(tx, ty))
        tx, ty = tx / ln, ty / ln
        nx, ny = -ty, tx
        side = 1 if (i // thorn_every) % 2 == 0 else -1
        # point thorns toward the moon glow where possible
        if (nx * (500 - px) + ny * (430 - py)) * side < 0 and rng.random() < 0.72:
            side = -side
        length = thorn_len * rng.uniform(0.55, 1.25)
        bw = width * rng.uniform(0.42, 0.7)
        bx, by = px + nx * side * width * 0.2, py + ny * side * width * 0.2
        tipx = px + nx * side * length + tx * length * 0.34 + rng.uniform(-4, 4)
        tipy = py + ny * side * length + ty * length * 0.34 + rng.uniform(-4, 4)
        p_a = (bx - tx * bw, by - ty * bw)
        p_b = (bx + tx * bw, by + ty * bw)
        d.polygon([(p_a[0] * S, p_a[1] * S), (p_b[0] * S, p_b[1] * S), (tipx * S, tipy * S)], fill=rgba((5, 4, 5), 255))
        d.line([(p_a[0] * S, p_a[1] * S), (tipx * S, tipy * S), (p_b[0] * S, p_b[1] * S)], fill=rgba((28, 11, 13), 220), width=max(1, int(1.5 * S)))
        # bone / dusty highlight on the lit edge of some thorns
        if rng.random() < bone_prob:
            hi_col = mix((208, 187, 160), (166, 120, 105), rng.random())
            ux, uy = (p_a[0] + tipx) / 2, (p_a[1] + tipy) / 2
            d.line([(ux * S, uy * S), (tipx * S, tipy * S)], fill=rgba(hi_col, int(rng.uniform(120, 205))), width=max(1, int(rng.uniform(1.2, 2.3) * S)))
            d.line([((p_a[0] * 0.7 + tipx * 0.3) * S), ((p_a[1] * 0.7 + tipy * 0.3) * S), (tipx * S, tipy * S)], fill=rgba(hi_col, 190), width=2)
        # occasional dark blood bead at a tip
        if rng.random() < 0.07:
            rr = rng.uniform(2.0, 4.0)
            d.ellipse(((tipx - rr) * S, (tipy - rr * 0.7) * S, (tipx + rr) * S, (tipy + rr * 1.5) * S), fill=rgba((142, 20, 31), 230))
            d.ellipse(((tipx - rr * 0.35) * S, (tipy - rr * 0.25) * S, (tipx + rr * 0.2) * S, (tipy + rr * 0.4) * S), fill=rgba((242, 184, 156), 210))


def cover_thorn() -> Image.Image:
    rng = np.random.default_rng(505)
    XX, YY = grid()
    x = XX / S
    y = YY / S
    stops = [(0.00, (5, 5, 6)), (0.34, (13, 8, 10)), (0.56, (34, 10, 14)), (0.72, (22, 8, 10)), (1.00, (5, 4, 5))]
    art = vgrad(stops)
    # wine moon / glow at centre
    cx, cy = 505.0, 426.0
    art = add_light(art, radial(XX, YY, cx * S, cy * S, 470 * S, 440 * S, 2.0), (118, 22, 30), 0.55)
    moon_r = 164.0
    d = np.sqrt((x - cx) ** 2 + (y - cy) ** 2)
    disk = np.clip((moon_r - d) / 2.4, 0.0, 1.0)
    moon_col = np.array((47, 11, 16), dtype=np.float32)
    # subtle mottled moon, lit from above-left
    mot = lowfreq(22, 26, seed=511, size=HW)
    lit = np.clip(1.0 - d / moon_r, 0, 1) ** 0.6
    moon_col_arr = moon_col + (mot - 0.5)[..., None] * np.array((24, 12, 12), dtype=np.float32) * 0.8 + lit[..., None] * np.array((88, 24, 28), dtype=np.float32) * 0.9
    # rim
    rim = np.exp(-((d - moon_r) / 3.2) ** 2) * (0.35 + 0.65 * np.clip(np.cos(np.arctan2(y - cy, x - cx) + 2.1), 0, 1))
    art = art * (1 - disk[..., None]) + moon_col_arr * disk[..., None]
    art = np.clip(art + rim[..., None] * np.array((172, 88, 78), dtype=np.float32) * 0.85, 0, 255)
    # halo + mist
    art = add_light(art, radial(XX, YY, cx * S, cy * S, 320 * S, 300 * S, 2.4), (120, 28, 32), 0.28)
    fog = lowfreq(22, 44, seed=512, size=HW)
    band = np.exp(-((y - 690) / 130.0) ** 2) * 0.8 + np.exp(-((y - 300) / 170.0) ** 2) * 0.35
    art = add_light(art, fog * band, (80, 40, 42), 0.34)
    base = to_pil(art).convert("RGBA")

    # --- brambles: crown of thorns around the moon, plus foreground crosses ----
    back, _ = blank()
    _bramble(back, [(160, 700), (156, 520), (206, 340), (330, 222), (486, 178), (646, 208), (778, 316), (846, 474), (838, 646)],
             width=12.0, seed=51, thorn_every=7, thorn_len=36, bone_prob=0.34, light_from=(0.6, 0.8))
    _bramble(back, [(834, 646), (760, 730), (640, 764), (520, 772), (398, 752), (286, 706), (220, 646)],
             width=10.5, seed=52, thorn_every=6, thorn_len=31, bone_prob=0.36, light_from=(0.6, -0.8))
    # a thinner tendril that leaves the crown and snakes up the right edge
    _bramble(back, [(846, 476), (906, 390), (928, 292), (890, 206), (838, 160)],
             width=8.0, seed=53, thorn_every=6, thorn_len=27, bone_prob=0.42, light_from=(0.5, 0.8))
    _bramble(back, [(158, 520), (94, 420), (78, 302), (112, 206), (168, 146)],
             width=7.5, seed=54, thorn_every=6, thorn_len=25, bone_prob=0.3, light_from=(0.5, 0.8))
    base = Image.alpha_composite(base, blur(back, 3.2 * S))
    base = Image.alpha_composite(base, back)

    front, _ = blank()
    _bramble(front, [(30, 884), (150, 824), (246, 742), (322, 660), (392, 612)],
             width=17.0, seed=55, thorn_every=6, thorn_len=46, bone_prob=0.5, light_from=(0.5, -0.8))
    _bramble(front, [(980, 892), (858, 824), (762, 744), (690, 668), (624, 604)],
             width=16.0, seed=56, thorn_every=6, thorn_len=44, bone_prob=0.48, light_from=(-0.5, -0.8))
    _bramble(front, [(86, 1000), (130, 902), (198, 836), (272, 792)],
             width=12.0, seed=57, thorn_every=6, thorn_len=34, bone_prob=0.36, light_from=(0.5, -0.8))
    _bramble(front, [(940, 1000), (888, 906), (824, 842), (764, 792)],
             width=11.0, seed=58, thorn_every=6, thorn_len=32, bone_prob=0.36, light_from=(-0.5, -0.8))
    base = Image.alpha_composite(base, front)

    # a few loose dark petals and bone dust
    petals = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    pd = ImageDraw.Draw(petals)
    for _ in range(8):
        px, py = rng.uniform(140, 860), rng.uniform(540, 840)
        rr = rng.uniform(7, 15)
        ang = rng.uniform(0, math.pi)
        pts = [(px + math.cos(ang + a) * rr * (0.55 if i % 2 else 1.0), py + math.sin(ang + a) * rr * 0.55) for i, a in enumerate(np.linspace(0, 2 * math.pi, 7))]
        pd.polygon([(qx * S, qy * S) for qx, qy in pts], fill=rgba(mix((46, 10, 16), (92, 20, 28), rng.random()), 235))
        pd.line([(pts[0][0] * S, pts[0][1] * S), (pts[3][0] * S, pts[3][1] * S)], fill=rgba((138, 52, 56), 160), width=2)
    base = Image.alpha_composite(base, blur(petals, 2.0 * S))
    base = Image.alpha_composite(base, petals)

    # faint purple-wine mist in the foreground
    mist = Image.new("RGBA", (HW, HW), (0, 0, 0, 0))
    md = ImageDraw.Draw(mist)
    for k in range(4):
        md.ellipse(((-60 + k * 40) * S, (730 + k * 18) * S, (1060 - k * 30) * S, (940 + k * 24) * S), fill=(55, 18, 24, 34))
    base = Image.alpha_composite(base, blur(mist, 34 * S))

    art = finish_art(base, grain=3.1, chroma=0.52, vignette=0.47, shade_bottom=0.88,
                     shade_color=(5, 4, 5), shade_start=700, seed=5505)
    art = header(art, "05 / 05")
    art = bottom_block(art, "05 · ТЕРНИИ · ШИПЫ И ЛУНА", "Thorn")
    return art


COVERS = {
    "cover-01": ("Midnight", "01 · НОЧЬ · МОКРЫЙ АСФАЛЬТ", cover_midnight),
    "cover-02": ("Velvet", "02 · БАРХАТ · ВИНО И ТЕНЬ", cover_velvet),
    "cover-03": ("Ashes", "03 · ПЕПЕЛ · УГЛИ ЕЩЁ ЖИВЫ", cover_ashes),
    "cover-04": ("Eclipse", "04 · ЗАТМЕНИЕ · КРОВЬ НА ЛУНЕ", cover_eclipse),
    "cover-05": ("Thorn", "05 · ТЕРНИИ · ШИПЫ И ЛУНА", cover_thorn),
}


def save_cover(key: str, img: Image.Image) -> dict:
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{key}.jpg"
    chosen = 88
    for q in (88, 89, 87, 90, 86, 85, 91):
        img.save(path, "JPEG", quality=q, optimize=True, progressive=True, subsampling=2)
        size = path.stat().st_size
        chosen = q
        if 100_000 <= size <= 250_000:
            break
    return {"key": key, "file": f"public/artwork/{key}.jpg", "mood": COVERS[key][0],
            "width": img.width, "height": img.height, "quality": chosen, "sizeBytes": path.stat().st_size}


# ---------------------------------------------------------------------------
# Contact sheet
# ---------------------------------------------------------------------------
def make_contact_sheet() -> None:
    CW, CH = 1700, 1540
    base = np.zeros((CH, CW, 3), dtype=np.float32)
    top, bottom = np.array((14, 10, 11), dtype=np.float32), np.array((6, 5, 6), dtype=np.float32)
    tt = np.linspace(0, 1, CH, dtype=np.float32)[:, None, None]
    base[:] = top * (1 - tt) + bottom * tt
    rng = np.random.default_rng(900)
    base += rng.standard_normal((CH, CW, 1)).astype(np.float32) * 1.6
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB")
    d = ImageDraw.Draw(img, "RGBA")

    # header
    layer = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    small_emblem(ld, 76, 58, 12.5, color=(190, 42, 54), bone=BONE)
    draw_tracked(ld, 100, 67, "HORIZON", F("seguisb.ttf", 16), rgba(BONE, 245), tracking=7.0)
    ld.rectangle((64, 158, 110, 162), fill=rgba((190, 42, 54), 245))
    ld.text((62, 246), "Пять тёмных настроений", font=F("georgiai.ttf", 64), fill=rgba((241, 231, 214), 255), anchor="ls")
    draw_tracked(ld, 1636, 104, "HORIZON · WELCOME ARTWORK", F("segoeuisl.ttf", 14), rgba((215, 196, 178), 230), tracking=3.0, anchor="rs")
    draw_tracked(ld, 1636, 136, "5 ОБЛОЖЕК · 1000 × 1000 JPEG Q88 · 2026", F("consola.ttf", 10), rgba((164, 144, 132), 230), tracking=1.6, anchor="rs")
    ld.line((64, 176, 1636, 176), fill=rgba((255, 255, 255), 22), width=1)
    img = Image.alpha_composite(img.convert("RGBA"), layer).convert("RGB")
    d = ImageDraw.Draw(img, "RGBA")

    tile, gap, label_h, row_gap = 500, 32, 76, 22
    x0, y0 = 68, 282
    moods = {"cover-01": ("Midnight", "НОЧЬ · МОКРЫЙ АСФАЛЬТ"), "cover-02": ("Velvet", "БАРХАТ · ВИНО И ТЕНЬ"),
             "cover-03": ("Ashes", "ПЕПЕЛ · УГЛИ ЕЩЁ ЖИВЫ"), "cover-04": ("Eclipse", "ЗАТМЕНИЕ · КРОВЬ НА ЛУНЕ"),
             "cover-05": ("Thorn", "ТЕРНИИ · ШИПЫ И ЛУНА")}
    keys = list(COVERS.keys())
    for i, key in enumerate(keys):
        col, row = i % 3, i // 3
        tx = x0 + col * (tile + gap)
        ty = y0 + row * (tile + label_h + row_gap)
        path = OUT / f"{key}.jpg"
        if not path.exists():
            continue
        cov = Image.open(path).convert("RGB").resize((tile, tile), Image.Resampling.LANCZOS)
        mask = Image.new("L", (tile, tile), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, tile - 1, tile - 1), radius=14, fill=255)
        shadow = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
        ImageDraw.Draw(shadow).rounded_rectangle((tx + 4, ty + 12, tx + tile + 4, ty + tile + 12), radius=16, fill=(0, 0, 0, 180))
        img = Image.alpha_composite(img.convert("RGBA"), shadow.filter(ImageFilter.GaussianBlur(18))).convert("RGB")
        img.paste(cov, (tx, ty), mask)
        d = ImageDraw.Draw(img, "RGBA")
        d.rounded_rectangle((tx, ty, tx + tile - 1, ty + tile - 1), radius=14, outline=rgba((255, 255, 255), 26), width=1)
        base_y = ty + tile + 30
        draw_tracked(d, tx + 2, base_y, f"{key.replace('cover-', '')} · {moods[key][0].upper()}", F("seguisb.ttf", 20),
                     rgba((241, 231, 214), 250), tracking=3.4)
        draw_tracked(d, tx + tile - 2, base_y - 1, f"{path.stat().st_size / 1024:.0f} KB · 1000×1000", F("consola.ttf", 10),
                     rgba((174, 154, 140), 225), tracking=1.2, anchor="rs")
        desc = moods[key][1].lower()
        d.text((tx + 2, base_y + 31), f"«{desc[0].upper() + desc[1:]}»", font=F("georgiai.ttf", 24), fill=rgba((222, 206, 190), 245), anchor="ls")
        draw_tracked(d, tx + tile - 2, base_y + 30, f"{key}.jpg", F("consola.ttf", 10), rgba((184, 60, 70), 230), tracking=1.2, anchor="rs")

    # info panel, sixth cell
    px = x0 + 2 * (tile + gap)
    py = y0 + (tile + label_h + row_gap)
    panel = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    pd = ImageDraw.Draw(panel)
    pd.rounded_rectangle((px, py, px + tile, py + tile), radius=18, fill=rgba((16, 11, 12), 255), outline=rgba((66, 32, 36), 255), width=2)
    pd.rectangle((px + 36, py + 38, px + 80, py + 42), fill=rgba((190, 42, 54), 245))
    draw_tracked(pd, px + 36, py + 72, "WELCOME ARTWORK", F("segoeuisl.ttf", 11), rgba((203, 164, 152), 235), tracking=2.8)
    pd.text((px + 34, py + 126), "Тёмная сторона", font=F("georgiai.ttf", 36), fill=rgba((241, 231, 214), 255), anchor="ls")
    lines = [
        ("Палитра", "уголь, бургунди, вино, кровь, пепел и костяной свет — без лайма"),
        ("Сцены", "ночной город под дождём, бархат, угли, затмение, терновый венец"),
        ("Свет", "только приглушённые блики: вино, тлеющий янтарь, старая кость"),
        ("Формат", "1000×1000 JPEG q88, 100–250 КБ; cover-01.jpg … cover-05.jpg"),
        ("Иконки", "тёмный знак Horizon: разорванное кольцо + острый H, safe-zone 20%"),
    ]
    yy = py + 168
    for label, body in lines:
        pd.text((px + 36, yy), label, font=F("seguisb.ttf", 13), fill=rgba((218, 92, 96), 245), anchor="ls")
        words = body.split(" ")
        cur, chunks = "", []
        for wd in words:
            if len(cur) + len(wd) + 1 > 46:
                chunks.append(cur)
                cur = wd
            else:
                cur = (cur + " " + wd).strip()
        if cur:
            chunks.append(cur)
        for k, chnk in enumerate(chunks):
            pd.text((px + 112, yy + k * 20), chnk, font=F("segoeui.ttf", 12), fill=rgba((206, 190, 174), 240), anchor="ls")
        yy += 24 + (len(chunks) - 1) * 20 + 12
    pd.line((px + 36, py + 414, px + tile - 36, py + 414), fill=rgba((255, 255, 255), 24), width=1)
    draw_tracked(pd, px + 36, py + 442, "ЧИТАЕМОСТЬ В 48 PX", F("segoeuisl.ttf", 10), rgba((178, 156, 144), 235), tracking=2.4)
    for j, key in enumerate(keys):
        p = OUT / f"{key}.jpg"
        if p.exists():
            th = Image.open(p).convert("RGB").resize((48, 48), Image.Resampling.LANCZOS)
            panel.paste(th, (px + 36 + j * 60, py + 456))
    img = Image.alpha_composite(img.convert("RGBA"), panel).convert("RGB")
    d = ImageDraw.Draw(img, "RGBA")

    # regeneration note + footer
    base = py + tile + 29
    draw_tracked(d, px + 2, base, "ВОСПРОИЗВОДИМОСТЬ", F("seguisb.ttf", 20), rgba((241, 231, 214), 250), tracking=3.4)
    draw_tracked(d, px + 2, base + 34, "python tools/artwork/artwork.py  ·  python tools/artwork/icons.py", F("consola.ttf", 10),
                 rgba((178, 158, 144), 225), tracking=0.9)
    d.line((64, CH - 58, 1636, CH - 58), fill=rgba((255, 255, 255), 20), width=1)
    draw_tracked(d, 68, CH - 26, "HORIZON · WELCOME ARTWORK · 2026", F("segoeuisl.ttf", 10), rgba((156, 138, 126), 220), tracking=2.2)
    draw_tracked(d, 1632, CH - 26, "ИСХОДНИКИ: tools/artwork/artwork.py · 1000×1000 JPEG Q88", F("consola.ttf", 10),
                 rgba((156, 138, 126), 200), tracking=0.8, anchor="rs")

    PREVIEW.mkdir(parents=True, exist_ok=True)
    out = PREVIEW / "covers-contact-sheet.jpg"
    img.save(out, "JPEG", quality=92, optimize=True, progressive=True, subsampling=2)
    print(f"contact sheet -> {out.relative_to(ROOT)}  ({out.stat().st_size / 1024:.0f} KB)")


def main() -> int:
    ap = argparse.ArgumentParser(description="Paint Horizon welcome artwork")
    ap.add_argument("--only", default="", help="comma separated cover keys (cover-01, ...)")
    ap.add_argument("--sheet-only", action="store_true")
    args = ap.parse_args()
    wanted = [x.strip() for x in args.only.split(",") if x.strip()]
    REPORTS.mkdir(parents=True, exist_ok=True)
    report_path = REPORTS / "artwork-report.json"
    report = {"generator": "tools/artwork/artwork.py", "covers": []}
    if report_path.exists() and wanted:
        try:
            report = json.loads(report_path.read_text(encoding="utf-8"))
        except Exception:
            pass
    by_key = {c["key"]: c for c in report.get("covers", [])}
    if not args.sheet_only:
        for key, (mood, kicker, fn) in COVERS.items():
            if wanted and key not in wanted:
                continue
            print(f"paint {key} ({mood}) ...", flush=True)
            info = save_cover(key, fn())
            by_key[key] = info
            print(f"  {info['width']}x{info['height']}  q={info['quality']}  {info['sizeBytes'] / 1024:.0f} KB", flush=True)
        report["covers"] = [by_key[k] for k in COVERS if k in by_key]
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.sheet_only or not wanted:
        make_contact_sheet()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
