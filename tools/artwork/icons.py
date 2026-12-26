#!/usr/bin/env python
"""Horizon icon family + favicon.

Dark ink / wine background, a broken eclipse ring in blood red, and a sharp
bone-coloured monogram H inside the ring.  Rendered at 2×
and Lanczos-downsampled for clean edges; maskable version keeps the emblem
inside the 20 % safe zone.

Outputs:
    public/icons/icon-192.png
    public/icons/icon-512.png
    public/icons/icon-maskable-512.png
    public/favicon.svg
    tools/artwork/preview/icons-preview.png
    tools/artwork/reports/icons-report.json
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
ICONS = ROOT / "public" / "icons"
PREVIEW = ROOT / "tools" / "artwork" / "preview"
REPORTS = ROOT / "tools" / "artwork" / "reports"

M = 1024
SS = 2
P = M * SS

BONE_TOP = (251, 242, 225)
BONE_BOTTOM = (184, 165, 143)
BLOOD_TOP = (206, 42, 55)
BLOOD_BOTTOM = (92, 14, 26)
BG_TOP = (18, 10, 12)
BG_BOTTOM = (7, 6, 7)

# emblem geometry in 1024 logical coordinates
CX, CY = 512.0, 512.0
R_OUT, R_IN = 344.0, 282.0
RING_ARCS = [(-28.0, 118.0), (152.0, 298.0)]

H_POLYGONS = [
    # left stem: beveled shoulder, blade-sharp bottom
    [(348, 316), (382, 286), (430, 286), (430, 680), (391, 758), (348, 680)],
    # right stem: mirrored bevel and blade-sharp bottom
    [(594, 286), (642, 286), (676, 316), (676, 680), (635, 758), (594, 680)],
    # crossbar joining the two stems
    [(430, 470), (594, 470), (594, 550), (430, 550)],
]


def annulus_arc(a0, a1, r_in=R_IN, r_out=R_OUT, cx=CX, cy=CY, steps=64, scale=1.0, offset=(0.0, 0.0)):
    """Polygon for an annular sector; angles in degrees, screen coords (y down)."""
    def pt(r, a):
        ar = math.radians(a)
        x = cx + r * math.cos(ar) * scale + offset[0]
        y = cy + r * math.sin(ar) * scale + offset[1]
        return (x * SS, y * SS)

    outer = [pt(r_out, a0 + (a1 - a0) * i / steps) for i in range(steps + 1)]
    inner = [pt(r_in, a1 - (a1 - a0) * i / steps) for i in range(steps + 1)]
    return outer + inner


def emblem_masks(scale=1.0, offset=(0.0, 0.0)):
    ring = Image.new("L", (P, P), 0)
    rd = ImageDraw.Draw(ring)
    for a0, a1 in RING_ARCS:
        rd.polygon(annulus_arc(a0, a1, scale=scale, offset=offset), fill=255)
    fm = Image.new("L", (P, P), 0)
    fd = ImageDraw.Draw(fm)
    for poly in H_POLYGONS:
        pts = []
        for x, y in poly:
            xx = CX + (x - CX) * scale + offset[0]
            yy = CY + (y - CY) * scale + offset[1]
            pts.append((xx * SS, yy * SS))
        fd.polygon(pts, fill=255)
    return ring, fm


def vgrad_2d(top, bottom, size=P):
    t = np.linspace(0.0, 1.0, size, dtype=np.float32)[:, None, None]
    return (np.array(top, dtype=np.float32)[None, None, :] * (1 - t) + np.array(bottom, dtype=np.float32)[None, None, :] * t).repeat(size, axis=1)


def gradient_fill(mask: Image.Image, top, bottom, left=None, right=None) -> Image.Image:
    arr = vgrad_2d(top, bottom)
    if left is not None and right is not None:
        x = np.linspace(0.0, 1.0, P, dtype=np.float32)[None, :, None]
        arr = arr * (1 - 0.26 * x) + np.array(right, dtype=np.float32)[None, None, :] * (0.26 * x)
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
    im.putalpha(mask)
    return im


def make_icon(scale=1.0, maskable=False) -> Image.Image:
    yy, xx = np.mgrid[0:P, 0:P].astype(np.float32)
    x = xx / P
    y = yy / P
    # wine-black background with a low, smouldering glow behind the emblem
    bg_arr = np.zeros((P, P, 3), dtype=np.float32)
    t = np.linspace(0, 1, P, dtype=np.float32)[:, None]
    bg_arr[:] = np.array(BG_TOP)[None, None, :] * (1 - t[..., None]) + np.array(BG_BOTTOM)[None, None, :] * t[..., None]
    glow = np.exp(-(((x - 0.5) / 0.56) ** 2 + ((y - 0.52) / 0.54) ** 2) * 2.0)
    bg_arr += glow[..., None] * np.array((68.0, 10.0, 15.0), dtype=np.float32)
    bg = Image.fromarray(np.clip(bg_arr, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
    bg = bg.filter(ImageFilter.GaussianBlur(0.8))

    if not maskable:
        alpha = Image.new("L", (P, P), 0)
        ImageDraw.Draw(alpha).rounded_rectangle((0, 0, P - 1, P - 1), radius=232 * SS, fill=255)
        bg.putalpha(alpha)
        rim = Image.new("RGBA", (P, P), (0, 0, 0, 0))
        ImageDraw.Draw(rim).rounded_rectangle((3 * SS, 3 * SS, P - 3 * SS, P - 3 * SS), radius=230 * SS,
                                              outline=(255, 236, 220, 22), width=2 * SS)
        bg = Image.alpha_composite(bg, rim)
        clip_alpha = bg.getchannel("A")
    else:
        clip_alpha = Image.new("L", (P, P), 255)

    ring_mask, f_mask = emblem_masks(scale=scale)
    union = ImageChops.lighter(ring_mask, f_mask)

    # drop shadow below the emblem
    shadow = Image.new("RGBA", (P, P), (0, 0, 0, 0))
    shadow.putalpha(union)
    shadow = shadow.filter(ImageFilter.GaussianBlur(12 * SS))
    sh_arr = np.asarray(shadow, dtype=np.float32)
    sh_alpha = Image.fromarray(np.clip(sh_arr[..., 3] * 0.82, 0, 255).astype(np.uint8), "L")
    sh_alpha = ImageChops.multiply(sh_alpha, clip_alpha)
    shadow.putalpha(sh_alpha)
    bg = Image.alpha_composite(bg, shadow)

    # blood halo + bone halo
    halo_r = ring_mask.filter(ImageFilter.GaussianBlur(22 * SS))
    halo_r_alpha = halo_r.point(lambda v: int(min(255, v * 0.42)))
    halo_r_alpha = ImageChops.multiply(halo_r_alpha, clip_alpha)
    halo_r = Image.new("RGBA", (P, P), (196, 38, 48, 0))
    halo_r.putalpha(halo_r_alpha)
    bg = Image.alpha_composite(bg, halo_r)
    halo_f = f_mask.filter(ImageFilter.GaussianBlur(20 * SS))
    halo_f_alpha = ImageChops.multiply(halo_f.point(lambda v: int(min(255, v * 0.2))), clip_alpha)
    halo_f = Image.new("RGBA", (P, P), (244, 226, 198, 0))
    halo_f.putalpha(halo_f_alpha)
    bg = Image.alpha_composite(bg, halo_f)

    # broken ring: blood gradient, a darker outer lip and a warm inner sheen
    ring = gradient_fill(ring_mask, BLOOD_TOP, BLOOD_BOTTOM)
    bg = Image.alpha_composite(bg, ring)
    sheen_mask = Image.new("L", (P, P), 0)
    ImageDraw.Draw(sheen_mask).polygon(annulus_arc(-4.0, 78.0, r_in=R_OUT - 15, r_out=R_OUT - 3, scale=scale), fill=255)
    sheen_mask = ImageChops.multiply(sheen_mask, ring_mask)
    sheen_mask = ImageChops.multiply(sheen_mask, clip_alpha)
    sheen = Image.new("RGBA", (P, P), (255, 196, 170, 0))
    sheen.putalpha(sheen_mask.point(lambda v: int(v * 0.34)))
    bg = Image.alpha_composite(bg, sheen)

    # bone H, with a bevel highlight along its upper edges
    f = gradient_fill(f_mask, BONE_TOP, BONE_BOTTOM)
    bg = Image.alpha_composite(bg, f)
    hi_mask = ImageChops.multiply(f_mask, ImageChops.invert(f_mask.filter(ImageFilter.MaxFilter(7))))
    hi_mask = ImageChops.multiply(hi_mask, clip_alpha)
    hi = Image.new("RGBA", (P, P), (255, 248, 235, 0))
    hi.putalpha(hi_mask.point(lambda v: int(v * 0.55)))
    bg = Image.alpha_composite(bg, hi)
    # warm reflected rim on the lower-right of the F
    sh2 = Image.new("RGBA", (P, P), (0, 0, 0, 0))
    sh2.putalpha(f_mask)
    sh2 = sh2.filter(ImageFilter.GaussianBlur(2 * SS))
    edge = ImageChops.subtract(f_mask, ImageChops.offset(sh2.getchannel("A"), -2 * SS, -2 * SS))
    edge = ImageChops.multiply(edge, clip_alpha)
    wrm = Image.new("RGBA", (P, P), (170, 48, 52, 0))
    wrm.putalpha(edge.point(lambda v: int(v * 0.5)))
    bg = Image.alpha_composite(bg, wrm)

    master = bg.resize((M, M), Image.Resampling.LANCZOS)
    return master


def main() -> int:
    ICONS.mkdir(parents=True, exist_ok=True)
    PREVIEW.mkdir(parents=True, exist_ok=True)
    REPORTS.mkdir(parents=True, exist_ok=True)
    standard = make_icon(scale=1.0, maskable=False)
    maskable = make_icon(scale=0.82, maskable=True)
    report = {"generator": "tools/artwork/icons.py", "palette": {"ink": "#070607", "wine": "#5c0e1a", "blood": "#ce2a37", "bone": "#fbf2e1"},
              "design": "sharp bone monogram H + broken blood eclipse ring", "monogram": "H", "icons": [], "favicon": {}}
    for size, name, im in (
        (192, "icon-192.png", standard.resize((192, 192), Image.Resampling.LANCZOS)),
        (512, "icon-512.png", standard.resize((512, 512), Image.Resampling.LANCZOS)),
        (512, "icon-maskable-512.png", maskable.resize((512, 512), Image.Resampling.LANCZOS)),
    ):
        path = ICONS / name
        im.save(path, "PNG", optimize=True)
        a = np.asarray(im.convert("RGBA"))
        alpha = a[..., 3].astype(np.int32)
        rr, gg, bb = a[..., 0].astype(np.int32), a[..., 1].astype(np.int32), a[..., 2].astype(np.int32)
        mark = (alpha > 128) & (((rr > 128) & (gg > 95) & (bb > 70)) | ((rr > 100) & (gg < 78) & (rr > gg + 30)))
        ys, xs = np.where(mark)
        bbox = [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())] if len(xs) else None
        report["icons"].append({"file": f"public/icons/{name}", "width": im.width, "height": im.height,
                                "sizeBytes": path.stat().st_size, "opaque": bool(np.all(alpha == 255)),
                                "markBBox": bbox,
                                "markMarginsPct": [round(bbox[0] / im.width * 100, 1), round(bbox[1] / im.height * 100, 1),
                                                   round((im.width - 1 - bbox[2]) / im.width * 100, 1), round((im.height - 1 - bbox[3]) / im.height * 100, 1)] if bbox else None})
        print(f"{name}: {im.width}x{im.height}  {path.stat().st_size / 1024:.1f} KB  bbox={bbox}")

    # --- favicon.svg: compact vector twin of the emblem -----------------------
    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Horizon">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#150d0f"/>
      <stop offset="1" stop-color="#070607"/>
    </linearGradient>
    <radialGradient id="glow" cx=".5" cy=".54" r=".52">
      <stop offset="0" stop-color="#5c0e1a" stop-opacity=".9"/>
      <stop offset="1" stop-color="#5c0e1a" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="wine" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#d43645"/>
      <stop offset="1" stop-color="#5c0e1a"/>
    </linearGradient>
    <linearGradient id="bone" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fbf2e1"/>
      <stop offset="1" stop-color="#b8a58f"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="14.5" fill="url(#bg)"/>
  <rect width="64" height="64" rx="14.5" fill="url(#glow)"/>
  <rect x="1" y="1" width="62" height="62" rx="13.8" fill="none" stroke="#ffecd8" stroke-opacity=".10"/>
  <g fill="none" stroke="url(#wine)" stroke-width="3.875">
    <path d="M49.27 22.82 A19.56 19.56 0 0 1 22.82 49.18"/>
    <path d="M14.73 41.18 A19.56 19.56 0 0 1 41.18 14.73"/>
  </g>
  <g fill="#000" opacity=".55" transform="translate(.32,.5)">
    <polygon points="21.75,19.75 23.875,17.875 26.875,17.875 26.875,42.5 24.44,47.375 21.75,42.5"/>
    <polygon points="37.125,17.875 40.125,17.875 42.25,19.75 42.25,42.5 39.69,47.375 37.125,42.5"/>
    <polygon points="26.875,29.375 37.125,29.375 37.125,34.375 26.875,34.375"/>
  </g>
  <g fill="url(#bone)">
    <polygon points="21.75,19.75 23.875,17.875 26.875,17.875 26.875,42.5 24.44,47.375 21.75,42.5"/>
    <polygon points="37.125,17.875 40.125,17.875 42.25,19.75 42.25,42.5 39.69,47.375 37.125,42.5"/>
    <polygon points="26.875,29.375 37.125,29.375 37.125,34.375 26.875,34.375"/>
  </g>
</svg>
"""
    fav = ROOT / "public" / "favicon.svg"
    fav.write_text(svg, encoding="utf-8", newline="\n")
    report["favicon"] = {"file": "public/favicon.svg", "sizeBytes": fav.stat().st_size}
    print(f"favicon.svg: {fav.stat().st_size} bytes")

    # --- preview sheet for the developer -------------------------------------
    PW, PH = 1100, 520
    pv = Image.new("RGB", (PW, PH), (10, 8, 9))
    pd = ImageDraw.Draw(pv)
    from PIL import ImageFont
    def pf(name, size):
        return ImageFont.truetype(str(Path("C:/Windows/Fonts") / name), size)
    pd.text((44, 46), "HORIZON — icon family", font=pf("georgiai.ttf", 32), fill=(235, 225, 208))
    pd.text((44, 88), "broken eclipse ring + bone monogram H / ink · wine · blood · bone", font=pf("segoeui.ttf", 13), fill=(160, 146, 134))
    big = standard.resize((256, 256), Image.Resampling.LANCZOS)
    pv.paste(big, (44, 140), big.split()[3] if big.mode == "RGBA" else None)
    x = 344
    for sz, lab in ((128, "128"), (64, "64"), (48, "48"), (32, "32"), (16, "16")):
        im = standard.resize((sz, sz), Image.Resampling.LANCZOS)
        pv.paste(im, (x, 160), im.split()[3] if im.mode == "RGBA" else None)
        pd.text((x, 160 + sz + 10), f"{lab} px", font=pf("consola.ttf", 10), fill=(160, 146, 134))
        x += sz + 30
    m = maskable.resize((192, 192), Image.Resampling.LANCZOS)
    pv.paste(m, (850, 150))
    pd.text((850, 354), "maskable 512 → 192", font=pf("consola.ttf", 10), fill=(160, 146, 134))
    # 48px strip on a light bone plate to test contrast
    pd.text((44, 446), "16 / 32 / 48 px on dark and on bone", font=pf("segoeui.ttf", 12), fill=(190, 174, 160))
    plate = Image.new("RGB", (320, 52), (224, 211, 192))
    for sz, off in ((48, 14), (32, 76), (16, 130)):
        im = standard.resize((sz, sz), Image.Resampling.LANCZOS)
        plate.paste(im, (off, (52 - sz) // 2), im.split()[3] if im.mode == "RGBA" else None)
    pv.paste(plate, (44, 470 - 2))
    for i, sz in enumerate((48, 32, 16)):
        im = standard.resize((sz, sz), Image.Resampling.LANCZOS)
        off = [400, 470, 530][i]
        pv.paste(im, (off, 480 - sz // 2 - 2), im.split()[3] if im.mode == "RGBA" else None)
    pv.save(PREVIEW / "icons-preview.png", "PNG", optimize=True)
    report["preview"] = "tools/artwork/preview/icons-preview.png"
    (REPORTS / "icons-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
