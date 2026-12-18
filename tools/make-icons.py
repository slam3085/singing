#!/usr/bin/env python3
"""Generate PWA icons as raw PNG (no PIL). 512x512 base, then sips resizes.

Design: solid primary (#963321) rounded square, light inner disc (#f8f6ed)
and a small dark disc — a simple znamec-like mark. No font dependency.
"""
import zlib, struct, math, os

SIZE = 512
PRIMARY = (150, 51, 33)      # #963321
LIGHT = (248, 246, 237)      # #f8f6ed

def in_rounded_square(x, y, size, r):
    # True if (x,y) is inside the rounded-rect of the full canvas with corner radius r
    if x < r and y < r:
        return (x - r) ** 2 + (y - r) ** 2 <= r * r
    if x >= size - r and y < r:
        return (x - (size - r - 1)) ** 2 + (y - r) ** 2 <= r * r
    if x < r and y >= size - r:
        return (x - r) ** 2 + (y - (size - r - 1)) ** 2 <= r * r
    if x >= size - r and y >= size - r:
        return (x - (size - r - 1)) ** 2 + (y - (size - r - 1)) ** 2 <= r * r
    return 0 <= x < size and 0 <= y < size

def in_disc(x, y, cx, cy, r):
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r

def pixel(x, y):
    # background transparent outside the rounded square
    if not in_rounded_square(x, y, SIZE, 96):
        return (0, 0, 0, 0)
    # base primary fill
    col = PRIMARY
    # light disc
    if in_disc(x, y, SIZE // 2, SIZE // 2, 168):
        col = LIGHT
    # small dark disc on top
    if in_disc(x, y, SIZE // 2, SIZE // 2, 72):
        col = PRIMARY
    return (col[0], col[1], col[2], 255)

def build(size):
    raw = bytearray()
    for y in range(size):
        raw.append(0)  # filter type 0 (None)
        for x in range(size):
            # sample from the 512 master by nearest scaling
            sx = int(x * SIZE / size)
            sy = int(y * SIZE / size)
            r, g, b, a = pixel(sx, sy)
            raw += bytes((r, g, b, a))
    def chunk(tag, data):
        c = tag + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xffffffff)
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)  # 8-bit, color type 6 (RGBA)
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", ihdr)
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    return png

def main():
    outdir = os.path.join(os.path.dirname(__file__), "..", "icons")
    os.makedirs(outdir, exist_ok=True)
    master = build(SIZE)
    with open(os.path.join(outdir, "icon-512.png"), "wb") as f:
        f.write(master)
    print("wrote icons/icon-512.png (%d bytes)" % len(master))

if __name__ == "__main__":
    main()
