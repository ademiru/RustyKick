"""Builds site/pixel.woff2 from the setup window's own 5x7 letters (installer/Scene.cs).

    python scripts/site-font.py

One pixel of a letter is 1/8 em: a font-size of 8, 16, 24... px keeps every edge sharp.
Only capitals exist; the page asks for them with text-transform.
"""
import re
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

ROOT = Path(__file__).parent.parent
OUT = ROOT / "site" / "pixel.woff2"
PX, ASCENT, DESCENT = 100, 10, 2

source = (ROOT / "installer" / "Scene.cs").read_text(encoding="utf8")
glyphs = {
    (m[1] or m[2]): [int(m[3][i : i + 2], 16) for i in range(0, 14, 2)]
    for m in re.finditer(r"""\{'(?:\\(.)|(.))',"([0-9A-F]{14})"\}""", source)
}
glyphs |= {
    ",": [0, 0, 0, 0, 0, 0x04, 0x08],
    ":": [0, 0, 0x04, 0, 0, 0x04, 0],
    "?": [0x0E, 0x11, 0x01, 0x06, 0x04, 0, 0x04],
    "+": [0, 0x04, 0x04, 0x1F, 0x04, 0x04, 0],
    "%": [0x19, 0x19, 0x02, 0x04, 0x08, 0x13, 0x13],
    "’": [0x04, 0x04, 0x08, 0, 0, 0, 0],
    "→": [0, 0x04, 0x02, 0x1F, 0x02, 0x04, 0],
    "↓": [0x04, 0x04, 0x04, 0x15, 0x0E, 0x04, 0],
}
# Marks sit at the same rows as in Scene.Text: -3 and -2 above, 7 and 8 below.
MARKS = {"İ": ("I", 0, 0x04, 0), "Ö": ("O", 0, 0x0A, 0), "Ü": ("U", 0, 0x0A, 0),
         "Ğ": ("G", 0x11, 0x0E, 0), "Ş": ("S", 0, 0, 0x04), "Ç": ("C", 0, 0, 0x04)}


def edges(rows):
    """First and last column with ink. Running text needs a narrow I and period; the window's short labels don't."""
    used = [col for col in range(5) if any(bits >> (4 - col) & 1 for bits in rows.values())]
    return used[0], used[-1]


def draw(rows):
    """rows: {row: bits}, row 0 at the top of a capital."""
    pen = TTGlyphPen(None)
    left = edges(rows)[0] if rows else 0
    for row, bits in rows.items():
        top, start = (7 - row) * PX, None
        for col in range(6):
            on = col < 5 and bits >> (4 - col) & 1
            if on and start is None:
                start = col
            elif not on and start is not None:
                a, b = (start - left) * PX, (col - left) * PX
                for step, at in enumerate([(a, top - PX), (a, top), (b, top), (b, top - PX)]):
                    (pen.lineTo if step else pen.moveTo)(at)
                pen.closePath()
                start = None
    return pen.glyph()


shapes = {ch: dict(enumerate(rows)) for ch, rows in glyphs.items()}
for ch, (base, higher, above, below) in MARKS.items():
    shapes[ch] = {**shapes[base], -3: higher, -2: above, 7: below, 8: 0x08 if below else 0}

names = {ch: f"u{ord(ch):04X}" for ch in shapes}
order = [".notdef", "space", *names.values()]
font = FontBuilder(8 * PX, isTTF=True)
font.setupGlyphOrder(order)
font.setupCharacterMap({32: "space", 160: "space", **{ord(ch): name for ch, name in names.items()}})
font.setupGlyf({".notdef": draw({}), "space": draw({}), **{names[ch]: draw(rows) for ch, rows in shapes.items()}})
widths = {names[ch]: edges(rows)[1] - edges(rows)[0] + 2 for ch, rows in shapes.items()}
font.setupHorizontalMetrics({name: (widths.get(name, 4) * PX, 0) for name in order})
font.setupHorizontalHeader(ascent=ASCENT * PX, descent=-DESCENT * PX)
font.setupNameTable({"familyName": "KickFlex Pixel", "styleName": "Regular"})
font.setupOS2(sTypoAscender=ASCENT * PX, sTypoDescender=-DESCENT * PX, usWinAscent=ASCENT * PX, usWinDescent=DESCENT * PX)
font.setupPost()
font.font.flavor = "woff2"
font.save(OUT)
print(len(shapes), "letters,", OUT.stat().st_size, "bytes")
