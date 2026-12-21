"""Render the Block week video ads: bw-video.html as the frame, a clay clip composited into its #clip box, then a
crossfade to the end card. Writes ad-V{n}-{slug}-1080.mp4 and -1080x1920.mp4 next to this folder.

Usage: python3 bw-video.py N SLUG FRAMES_DIR  (FRAMES_DIR holds the clip's 960x540 PNG frames at 24 fps, in order)
Needs system Chrome for Playwright, Pillow and ffmpeg.
"""
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
n, slug, frames_dir = sys.argv[1], sys.argv[2], Path(sys.argv[3])
frames = sorted(frames_dir.glob("*.png"))
FPS, FADE, CARD = 24, 10, 38  # crossfade and end-card frames

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome")
    page = browser.new_page(viewport={"width": 1080, "height": 1920})
    shots = {}
    for h in (1080, 1920):
        for card in ("", "1"):
            page.goto(f"{(HERE / 'bw-video.html').as_uri()}?ad={n}&h={h}&card={card}")
            page.wait_for_load_state("networkidle")
            page.evaluate("document.fonts.ready")
            path = Path(f"/tmp/bwv-{n}-{h}-{card or 0}.png")
            page.locator("#ad").screenshot(path=str(path))
            box = page.locator("#clip").bounding_box() if not card else None
            shots[(h, card)] = (path, box)
    browser.close()

for h, suffix in ((1080, "1080"), (1920, "1080x1920")):
    base_path, box = shots[(h, "")]
    base, card = Image.open(base_path).convert("RGB"), Image.open(shots[(h, "1")][0]).convert("RGB")
    x, y, w, hh = (round(v) for v in (box["x"], box["y"], box["width"], box["height"]))
    mask = Image.new("L", (w, hh), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, hh - 1), radius=32, fill=255)
    out = HERE.parent / f"ad-V{n}-{slug}-{suffix}.mp4"
    enc = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{base.width}x{base.height}",
                            "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "22", "-pix_fmt", "yuv420p",
                            "-movflags", "+faststart", "-an", str(out)], stdin=subprocess.PIPE)
    last = None
    for f in frames:
        last = base.copy()
        last.paste(Image.open(f).convert("RGB").resize((w, hh), Image.LANCZOS), (x, y), mask)
        enc.stdin.write(last.tobytes())
    for i in range(FADE):
        enc.stdin.write(Image.blend(last, card, (i + 1) / FADE).tobytes())
    for _ in range(CARD):
        enc.stdin.write(card.tobytes())
    enc.stdin.close()
    enc.wait()
    print(out.name, round((len(frames) + FADE + CARD) / FPS, 1), "s")
