"""Procedural high-DPI optical iris icon generator for LUTFILMS · 潜影台 desktop builds.

Generates multi-resolution assets under `desktop/icons/`:
  - `lutfilms.ico` (16, 24, 32, 48, 64, 128, 256 px Windows executable & taskbar icon)
  - `icon.png` (512x512 master RGBA PNG for Tauri v2 / macOS iconutil / Linux)
  - `128x128.png`, `128x128@2x.png`, `32x32.png` (Tauri v2 standard bundle set)
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw


def render_lutfilms_master_icon(canvas_size: int = 1024) -> Image.Image:
    """Render a 1024x1024 supersampled warm-obsidian & 24K-gold 8-blade optical aperture icon."""
    img = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")

    pad = int(canvas_size * 0.055)
    radius = int(canvas_size * 0.225)
    box = (pad, pad, canvas_size - pad, canvas_size - pad)

    # Outer warm-obsidian machined housing
    draw.rounded_rectangle(box, radius=radius, fill=(14, 12, 11, 255), outline=(58, 48, 37, 255), width=10)

    inset1 = pad + int(canvas_size * 0.024)
    draw.rounded_rectangle(
        (inset1, inset1, canvas_size - inset1, canvas_size - inset1),
        radius=int(radius * 0.90),
        outline=(212, 169, 106, 95),
        width=4,
    )

    cx = canvas_size * 0.5
    cy = canvas_size * 0.5

    # Barrel concentric knurling rings
    r_outer_bezel = canvas_size * 0.375
    r_gold_ring = canvas_size * 0.342
    r_chamber = canvas_size * 0.312

    draw.ellipse(
        (cx - r_outer_bezel, cy - r_outer_bezel, cx + r_outer_bezel, cy + r_outer_bezel),
        fill=(22, 19, 17, 255),
        outline=(84, 68, 49, 255),
        width=8,
    )
    draw.ellipse(
        (cx - r_gold_ring, cy - r_gold_ring, cx + r_gold_ring, cy + r_gold_ring),
        fill=(11, 10, 9, 255),
        outline=(214, 170, 104, 245),
        width=12,
    )

    # Subtle 81-lambda spectral dispersion arcs inside lens mount
    arc_box = (cx - r_chamber, cy - r_chamber, cx + r_chamber, cy + r_chamber)
    draw.arc(arc_box, start=202, end=258, fill=(224, 108, 78, 195), width=10)
    draw.arc(arc_box, start=258, end=312, fill=(228, 182, 106, 215), width=10)
    draw.arc(arc_box, start=22, end=86, fill=(88, 168, 196, 175), width=9)

    # 8 precision geometric iris aperture blades
    num_blades = 8
    r_iris_outer = canvas_size * 0.285
    r_iris_inner = canvas_size * 0.128
    for i in range(num_blades):
        a0 = (2.0 * math.pi * i) / num_blades - 0.18
        a1 = a0 + (2.0 * math.pi / num_blades) * 0.86
        a_tip = a0 + (2.0 * math.pi / num_blades) * 1.18

        p1 = (cx + r_iris_outer * math.cos(a0), cy + r_iris_outer * math.sin(a0))
        p2 = (cx + r_iris_outer * math.cos(a1), cy + r_iris_outer * math.sin(a1))
        p3 = (cx + r_iris_inner * math.cos(a_tip), cy + r_iris_inner * math.sin(a_tip))

        shade = 28 + (i % 2) * 8
        draw.polygon([p1, p2, p3], fill=(shade + 4, shade + 1, shade - 1, 255))
        draw.line([p2, p3], fill=(214, 170, 104, 155), width=5)

    # Central optical glass pupil & gold reticle ring
    r_pupil = canvas_size * 0.122
    draw.ellipse(
        (cx - r_pupil, cy - r_pupil, cx + r_pupil, cy + r_pupil),
        fill=(9, 11, 14, 255),
        outline=(226, 183, 116, 255),
        width=9,
    )

    # Multi-coated lens highlight glint
    gx = cx - r_pupil * 0.34
    gy = cy - r_pupil * 0.34
    gr = r_pupil * 0.28
    draw.ellipse((gx - gr, gy - gr, gx + gr, gy + gr), fill=(255, 236, 200, 165))

    gr2 = r_pupil * 0.12
    gx2 = cx + r_pupil * 0.32
    gy2 = cy + r_pupil * 0.30
    draw.ellipse((gx2 - gr2, gy2 - gr2, gx2 + gr2, gy2 + gr2), fill=(116, 188, 214, 125))

    return img


def generate_all_icons(output_dir: Path | None = None) -> dict[str, str]:
    repo_root = Path(__file__).resolve().parents[1]
    out_dir = (output_dir or (repo_root / "desktop" / "icons")).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    master = render_lutfilms_master_icon(1024)

    png_512 = master.resize((512, 512), Image.Resampling.LANCZOS)
    icon_png_path = out_dir / "icon.png"
    png_512.save(icon_png_path, format="PNG")

    png_256 = master.resize((256, 256), Image.Resampling.LANCZOS)
    png_256.save(out_dir / "128x128@2x.png", format="PNG")
    master.resize((128, 128), Image.Resampling.LANCZOS).save(out_dir / "128x128.png", format="PNG")
    master.resize((32, 32), Image.Resampling.LANCZOS).save(out_dir / "32x32.png", format="PNG")

    ico_path = out_dir / "lutfilms.ico"
    ico_sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    png_256.save(ico_path, format="ICO", sizes=ico_sizes)

    legacy_ico = out_dir / "actinor.ico"
    if legacy_ico.is_file():
        try:
            legacy_ico.unlink()
        except OSError:
            pass

    return {
        "ico": str(ico_path),
        "png512": str(icon_png_path),
    }


if __name__ == "__main__":
    paths = generate_all_icons()
    print(f"Generated LUTFILMS desktop icons: {paths}")

