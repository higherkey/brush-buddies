#!/usr/bin/env python3
"""Trims each picture written by tools/buddy-art.cjs to its content.

Renders the SVG with CairoSVG, finds the drawn area, and rewrites the
viewBox as a square around it with the feet on the bottom edge, so every
buddy sits the same way in a card. Needs: pip install cairosvg pillow.

Usage: python3 tools/crop-buddy-art.py <rawDir> <outDir>
"""
import io
import pathlib
import re
import sys

import cairosvg
from PIL import Image

SCALE = 4
PAD = 6

def crop(source: str) -> str:
    match = re.search(r'viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"', source)
    x0, y0, width, height = map(float, match.groups())
    png = cairosvg.svg2png(bytestring=source.encode(), output_width=int(width * SCALE), output_height=int(height * SCALE))
    left, top, right, bottom = Image.open(io.BytesIO(png)).getchannel("A").getbbox()
    left, right = x0 + left / SCALE, x0 + right / SCALE
    top, bottom = y0 + top / SCALE, y0 + bottom / SCALE
    side = max(right - left, bottom - top) + PAD * 2
    cx = (left + right) / 2
    vx, vy = cx - side / 2, bottom + PAD - side
    return source.replace(match.group(0), f'viewBox="{vx:.1f} {vy:.1f} {side:.1f} {side:.1f}"', 1)

def main(raw_dir: str, out_dir: str) -> None:
    out = pathlib.Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for path in sorted(pathlib.Path(raw_dir).glob("*.svg")):
        (out / path.name).write_text(crop(path.read_text()))
    print(f"Cropped {len(list(out.glob('*.svg')))} buddies into {out}")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
