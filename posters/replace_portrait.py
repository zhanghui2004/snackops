"""Replace only the circular portrait in the poster; leave everything else untouched."""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image

POSTER = Path(
    r"C:\Users\Acer\.cursor\projects\c-Users-Acer-snack-agent-studio\assets"
    r"\_____-4f51f8b7-28b7-4fd8-a66e-5f8c5e98764a.jpg"
)
SRC = Path(
    r"C:\Users\Acer\.cursor\projects\c-Users-Acer-snack-agent-studio\assets"
    r"\_____-858c10c6-d88c-458a-b6be-3acc568faa1c.png"
)
OUT_DIR = Path(r"C:\Users\Acer\snack-agent-studio\posters")
DESKTOP = Path.home() / "Desktop"


def find_poster_circle(rgb: np.ndarray) -> tuple[float, float, float]:
    """Fit the inner photo disk (inside the cyan glow ring)."""
    arr = rgb.astype(np.int16)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    def is_photo(y: int, x: int) -> bool:
        rr, gg, bb = int(r[y, x]), int(g[y, x]), int(b[y, x])
        glow = bb > 170 and gg > 150 and (bb - rr) > 50 and rr < 180
        white = rr > 210 and gg > 220 and bb > 230
        poster = bb > 100 and rr < 50 and gg < 120 and (bb - rr) > 60
        return not (glow or white or poster)

    best = None
    for tcy in range(455, 476):
        for tcx in range(145, 166):
            radii: list[int] = []
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                hit = None
                for rad in range(40, 160):
                    x = tcx + dx * rad
                    y = tcy + dy * rad
                    if not (0 <= x < rgb.shape[1] and 0 <= y < rgb.shape[0]):
                        break
                    if not is_photo(y, x):
                        hit = rad
                        break
                if hit is None:
                    break
                radii.append(hit)
            if len(radii) != 4:
                continue
            mn, mx = min(radii), max(radii)
            score = mn - (mx - mn)
            if best is None or score > best[0]:
                best = (score, float(tcx), float(tcy), float(mn))
    assert best is not None
    return best[1], best[2], best[3] - 1.0


def extract_person(src_rgba: np.ndarray) -> tuple[np.ndarray, tuple[int, int, int, int]]:
    """Keep the person silhouette; drop thin decorative arcs."""
    a = src_rgba[:, :, 3]
    # Person = opaque pixels with dense neighborhood (arcs are thin)
    opaque = a >= 180
    h, w = opaque.shape
    keep = np.zeros_like(opaque)
    ys, xs = np.where(opaque)
    for y, x in zip(ys.tolist(), xs.tolist()):
        y0, y1 = max(0, y - 3), min(h, y + 4)
        x0, x1 = max(0, x - 3), min(w, x + 4)
        if opaque[y0:y1, x0:x1].mean() >= 0.75:
            keep[y, x] = True
    # Bounding box with padding
    ys, xs = np.where(keep)
    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())
    pad = 4
    x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
    x1, y1 = min(w - 1, x1 + pad), min(h - 1, y1 + pad)
    person = src_rgba[y0 : y1 + 1, x0 : x1 + 1].copy()
    mask = keep[y0 : y1 + 1, x0 : x1 + 1]
    person[~mask, 3] = 0
    return person, (x0, y0, x1, y1)


def main() -> None:
    poster = Image.open(POSTER).convert("RGB")
    src = Image.open(SRC).convert("RGBA")
    poster_np = np.array(poster)
    src_np = np.array(src)

    pcx, pcy, pr = find_poster_circle(poster_np)
    print(f"poster circle: ({pcx:.1f}, {pcy:.1f}) r={pr:.1f}")

    person, bbox = extract_person(src_np)
    print(f"person crop bbox={bbox} size={person.shape[1]}x{person.shape[0]}")

    # Scale person so the bust fits the circle (similar visual weight to original)
    # Target: person height ~ 1.85 * radius (head-to-shoulder fills circle)
    target_h = int(pr * 1.92)
    scale = target_h / person.shape[0]
    target_w = max(1, int(round(person.shape[1] * scale)))
    person_img = Image.fromarray(person, mode="RGBA").resize(
        (target_w, target_h), Image.Resampling.LANCZOS
    )
    person_r = np.array(person_img)
    print(f"scaled person {target_w}x{target_h} scale={scale:.3f}")

    out = poster_np.copy()
    h, w = out.shape[:2]

    # 1) Fill poster inner circle with black (matches source presentation)
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.sqrt((xx - pcx) ** 2 + (yy - pcy) ** 2)
    circle = dist <= pr
    # soft rim so we don't eat the glow ring
    rim = np.clip((pr + 0.5 - dist) / 1.25, 0.0, 1.0)
    for i in range(3):
        ch = out[:, :, i].astype(np.float64)
        out[:, :, i] = np.clip(ch * (1.0 - rim) + 0.0 * rim, 0, 255)

    # 2) Paste person centered in circle, slightly biased up (faces sit above center)
    paste_x = int(round(pcx - target_w / 2))
    paste_y = int(round(pcy - target_h / 2 - pr * 0.06))

    # Clip paste region to poster
    src_y0 = max(0, -paste_y)
    src_x0 = max(0, -paste_x)
    dst_y0 = max(0, paste_y)
    dst_x0 = max(0, paste_x)
    dst_y1 = min(h, paste_y + target_h)
    dst_x1 = min(w, paste_x + target_w)
    src_y1 = src_y0 + (dst_y1 - dst_y0)
    src_x1 = src_x0 + (dst_x1 - dst_x0)

    patch = person_r[src_y0:src_y1, src_x0:src_x1].astype(np.float64)
    alpha = patch[:, :, 3] / 255.0

    # Only draw inside the circle
    sub_dist = dist[dst_y0:dst_y1, dst_x0:dst_x1]
    inside = np.clip((pr - sub_dist) / 1.0, 0.0, 1.0)
    alpha = alpha * inside

    for i in range(3):
        dst = out[dst_y0:dst_y1, dst_x0:dst_x1, i].astype(np.float64)
        out[dst_y0:dst_y1, dst_x0:dst_x1, i] = np.clip(
            patch[:, :, i] * alpha + dst * (1.0 - alpha), 0, 255
        )

    # Safety: ensure glow ring band unchanged from original poster
    orig = poster_np
    band = (dist > (pr + 1.5)) & (dist < (pr + 28))
    out[band] = orig[band]

    result = Image.fromarray(out.astype(np.uint8), mode="RGB")
    jpg = OUT_DIR / "portrait-replaced.jpg"
    png = OUT_DIR / "portrait-replaced.png"
    result.save(jpg, quality=95)
    result.save(png)
    result.save(DESKTOP / "portrait-replaced.jpg", quality=95)
    result.crop((20, 320, 320, 640)).save(OUT_DIR / "_replaced-portrait-crop.png")

    # Verify outside circle unchanged
    delta = np.abs(out.astype(np.int16) - orig.astype(np.int16)).sum(axis=2)
    changed_outside = int(((delta > 0) & (dist > pr + 2)).sum())
    changed_inside = int(((delta > 0) & (dist <= pr)).sum())
    print(f"changed inside={changed_inside} outside={changed_outside}")
    print(f"saved {jpg}")


if __name__ == "__main__":
    main()
