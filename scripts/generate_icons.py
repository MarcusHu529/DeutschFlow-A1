#!/usr/bin/env python3
"""Generate crisp supersampled iOS & PWA icons for DeutschFlow A1.

Outputs:
  icons/apple-touch-icon.png (180x180, opaque)
  icons/icon-192.png (192x192, opaque)
  icons/icon-512.png (512x512, opaque)
Also prints the compact base64 data URI for embedding in index.html.
"""

from __future__ import annotations

import base64
import io
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "icons"

BG = (17, 24, 39)         # Deep ink #111827
WHITE = (255, 255, 255)   # Crisp white
SUBTLE_INK = (39, 51, 74) # Refined dark bar stripe
CRIMSON = (220, 38, 38)   # #DC2626
GOLD = (245, 158, 11)     # #F59E0B
COBALT = (56, 130, 246)   # Subtle accent dot / highlight


def draw_icon_canvas(size: int) -> Image.Image:
    """Render icon at 4x resolution and downsample with LANCZOS."""
    scale = 4
    w = h = size * scale
    img = Image.new("RGB", (w, h), BG)
    draw = ImageDraw.Draw(img)

    # Subtle inner radial-like depth frame using flat layered rounded rectangles
    pad = int(w * 0.055)
    radius = int(w * 0.21)
    draw.rounded_rectangle(
        [pad, pad, w - pad, h - pad],
        radius=radius,
        outline=(42, 53, 74),
        width=max(2, int(w * 0.008)),
    )

    # Geometric "DF" monogram drawn with crisp vector primitives so it looks
    # identical on any machine regardless of installed fonts.
    stroke = int(w * 0.072)
    top_y = int(w * 0.27)
    bot_y = int(w * 0.65)
    mid_y = (top_y + bot_y) // 2

    # --- Letter D ---
    d_left = int(w * 0.20)
    d_spine_mid = d_left + stroke // 2
    d_arc_right = int(w * 0.475)
    d_straight_end = int(w * 0.31)
    # Left vertical bar
    draw.rectangle([d_left, top_y, d_left + stroke, bot_y], fill=WHITE)
    # Top & bottom horizontal bridges
    draw.rectangle([d_left, top_y, d_straight_end, top_y + stroke], fill=WHITE)
    draw.rectangle([d_left, bot_y - stroke, d_straight_end, bot_y], fill=WHITE)
    # Outer semicircle arc for D using pieslice + inner cutout
    arc_h = bot_y - top_y
    arc_left = d_straight_end - arc_h // 2
    arc_right = d_straight_end + arc_h // 2
    draw.ellipse([arc_left, top_y, arc_right, bot_y], fill=WHITE)
    # Cut interior D bowl cleanly
    draw.rectangle(
        [d_left + stroke, top_y + stroke, d_straight_end, bot_y - stroke],
        fill=BG,
    )
    draw.ellipse(
        [
            arc_left + stroke,
            top_y + stroke,
            arc_right - stroke,
            bot_y - stroke,
        ],
        fill=BG,
    )
    # Re-ensure clean vertical spine on left side
    draw.rectangle([d_left, top_y, d_left + stroke, bot_y], fill=WHITE)
    # Rounded corner polish caps on D spine
    _ = d_spine_mid, d_arc_right

    # --- Letter F ---
    f_left = int(w * 0.57)
    f_right = int(w * 0.80)
    f_mid_right = int(w * 0.755)
    # Vertical stem
    draw.rectangle([f_left, top_y, f_left + stroke, bot_y], fill=WHITE)
    # Top bar
    draw.rectangle([f_left, top_y, f_right, top_y + stroke], fill=WHITE)
    # Middle bar slightly higher for visual balance
    f_mid_top = int(w * 0.432)
    draw.rectangle([f_left, f_mid_top, f_mid_right, f_mid_top + stroke], fill=WHITE)
    # Clean corner caps
    _ = mid_y

    # --- Subtle German 3-stripe accent bar beneath monogram ---
    bar_y1 = int(w * 0.745)
    bar_h = max(4, int(w * 0.044))
    bar_y2 = bar_y1 + bar_h
    total_bar_w = int(w * 0.58)
    bar_x1 = (w - total_bar_w) // 2
    seg_w = total_bar_w // 3
    gap = int(w * 0.018)

    # Left segment (cobalt-slate representing der/dark band harmony)
    draw.rounded_rectangle(
        [bar_x1, bar_y1, bar_x1 + seg_w - gap // 2, bar_y2],
        radius=bar_h // 2,
        fill=COBALT,
    )
    # Middle segment (die / crimson)
    m_x1 = bar_x1 + seg_w + gap // 2
    m_x2 = bar_x1 + 2 * seg_w - gap // 2
    draw.rounded_rectangle(
        [m_x1, bar_y1, m_x2, bar_y2],
        radius=bar_h // 2,
        fill=CRIMSON,
    )
    # Right segment (gold accent)
    r_x1 = bar_x1 + 2 * seg_w + gap // 2
    r_x2 = bar_x1 + total_bar_w
    draw.rounded_rectangle(
        [r_x1, bar_y1, r_x2, bar_y2],
        radius=bar_h // 2,
        fill=GOLD,
    )

    _ = SUBTLE_INK
    return img.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    specs = [
        ("apple-touch-icon.png", 180),
        ("icon-192.png", 192),
        ("icon-512.png", 512),
    ]
    for filename, size in specs:
        icon = draw_icon_canvas(size)
        out_path = ICONS_DIR / filename
        icon.save(out_path, format="PNG", optimize=True)
        print(f"Wrote {out_path} ({out_path.stat().st_size} bytes)")

    # Generate compact quantized base64 PNG for single-file HTML embedding
    touch_img = draw_icon_canvas(180).quantize(colors=64, method=Image.Quantize.MEDIANCUT)
    buf = io.BytesIO()
    touch_img.save(buf, format="PNG", optimize=True)
    raw = buf.getvalue()
    b64 = base64.b64encode(raw).decode("ascii")
    print(f"EMBED_PNG_BYTES={len(raw)}")
    print(f"EMBED_DATA_URI=data:image/png;base64,{b64}")


if __name__ == "__main__":
    main()
