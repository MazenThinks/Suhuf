"""
The Surah titles' calligraphy (design system §3.1): writes public/surah-names/001.svg … 114.svg
and content/surah-calligraphy.json from the King Fahd Complex's Surah-header font.

The font is QCF4_QBSML.ttf ("QCF_BSML", version 5.00, King Fahad Complex), the header font of
the Complex's digital Madinah Mushaf (QCF V4), as kept in github.com/nuqayah/qpc-fonts at
mushaf-v4-hafs/QCF4_QBSML.ttf. Its code points U+F100 … U+F171 hold the 114 Surah titles in
the Mushaf's Thuluth, one glyph each ("سُورَةُ" and the name, with its harakat and the small
ornamental marks of the calligraphy). The script copies each glyph's outlines as they are:

- y is flipped (fonts count up, SVG counts down), and every title shares one vertical frame (the
  highest and lowest point of all 114), so their baselines line up;
- each title is as wide as its glyph's advance, or its ink where that reaches further;
- the path is written with relative commands, and a TrueType curve's implied on-curve points as
  SVG's smooth quadratic (T), which is the same curve exactly: no point is moved or rounded.

It needs fontTools (pip install fonttools) and is run by hand, not by the build:

    python3 scripts/surah-calligraphy.py path/to/QCF4_QBSML.ttf

It refuses a font with another SHA-256 than the one below. It writes content/surah-calligraphy.json
(the source, and each title's width in the shared height: the reader sizes a title before it has
loaded) and content/surah-calligraphy.sha256 (each file's SHA-256, which
tests/surah-calligraphy.test.ts checks).
"""

import hashlib
import json
import sys
from pathlib import Path

from fontTools.pens.basePen import BasePen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont

FONT_SHA256 = "5ecd75d72ad54df78f3d3bb402c82cd294e769f7a8b3110b2548685327726345"
SOURCE = "https://github.com/nuqayah/qpc-fonts/blob/8a4f39d563ea69c994416a1692827e38156c548d/mushaf-v4-hafs/QCF4_QBSML.ttf"
FIRST = 0xF100
ROOT = Path(__file__).resolve().parent.parent


def num(v: float) -> str:
    """A coordinate as short as SVG allows: 12, -3.5, .5"""
    s = str(int(v)) if v == int(v) else repr(v)
    if s.startswith("0."):
        s = s[1:]
    elif s.startswith("-0."):
        s = "-" + s[2:]
    return s


class RelativePen(BasePen):
    """SVG path data, relative commands only, in a frame that flips y and shifts x and y."""

    def __init__(self, glyph_set, dx: float, top: float):
        super().__init__(glyph_set)
        self.dx, self.top = dx, top
        self.parts: list[str] = []
        self.cmd = ""
        self.last: str | None = None
        self.cur = (0.0, 0.0)
        self.start = (0.0, 0.0)

    def map(self, p):
        return (p[0] - self.dx, self.top - p[1])

    def emit(self, cmd: str, *values: float):
        # The same command again needs no letter (after m, that is l).
        if cmd != self.cmd or cmd == "m":
            self.parts.append(cmd)
            self.last = None
        for v in values:
            s = num(v)
            # A minus sign separates numbers on its own, and so does a leading point after a
            # number that already has one ("3.5.5" is 3.5 and .5).
            if self.last is not None and not (
                s.startswith("-") or (s.startswith(".") and "." in self.last)
            ):
                self.parts.append(" ")
            self.parts.append(s)
            self.last = s
        self.cmd = "l" if cmd == "m" else cmd

    def rel(self, p):
        return (p[0] - self.cur[0], p[1] - self.cur[1])

    def _moveTo(self, pt):
        p = self.map(pt)
        d = self.rel(p)
        self.emit("m", *d)
        self.cur = self.start = p

    def _lineTo(self, pt):
        p = self.map(pt)
        dx, dy = self.rel(p)
        if dy == 0:
            self.emit("h", dx)
        elif dx == 0:
            self.emit("v", dy)
        else:
            self.emit("l", dx, dy)
        self.cur = p

    def _qCurveToOne(self, pt1, pt2):
        c, p = self.map(pt1), self.map(pt2)
        self.emit("q", *self.rel(c), p[0] - self.cur[0], p[1] - self.cur[1])
        self.cur = p

    def qCurveTo(self, *points):
        # TrueType: off-curve points with implied on-curve points between them. The first segment
        # is a Q; every next one's control point is the last one's reflected through the implied
        # point, which is what T means.
        if points[-1] is None:
            super().qCurveTo(*points)
            return
        offs, end = [self.map(p) for p in points[:-1]], self.map(points[-1])
        if len(offs) == 1:
            self.emit("q", *self.rel(offs[0]), end[0] - self.cur[0], end[1] - self.cur[1])
            self.cur = end
            return
        mids = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(offs, offs[1:])]
        first = mids[0]
        self.emit("q", *self.rel(offs[0]), first[0] - self.cur[0], first[1] - self.cur[1])
        self.cur = first
        for p in [*mids[1:], end]:
            self.emit("t", *self.rel(p))
            self.cur = p

    def _closePath(self):
        self.parts.append("z")
        self.cmd = "z"
        self.cur = self.start

    def _endPath(self):
        self._closePath()

    def path(self) -> str:
        return "".join(self.parts)


def main():
    font_path = Path(sys.argv[1])
    data = font_path.read_bytes()
    sha = hashlib.sha256(data).hexdigest()
    if sha != FONT_SHA256:
        sys.exit(f"Not the expected font: SHA-256 {sha}")
    font = TTFont(font_path)
    glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
    titles = []
    for n in range(1, 115):
        name = cmap[FIRST + n - 1]
        bounds = BoundsPen(glyphs)
        glyphs[name].draw(bounds)
        titles.append((n, name, glyphs[name].width, bounds.bounds))
    low = min(b[1] for *_, b in titles)
    high = max(b[3] for *_, b in titles)
    height = high - low

    out = ROOT / "public" / "surah-names"
    out.mkdir(parents=True, exist_ok=True)
    widths, sums = [], []
    for n, name, advance, (x0, _y0, x1, _y1) in titles:
        left, right = min(0, x0), max(advance, x1)
        pen = RelativePen(glyphs, left, high)
        glyphs[name].draw(pen)
        svg = (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {right - left} {height}">'
            f'<path d="{pen.path()}"/></svg>\n'
        ).encode()
        (out / f"{n:03d}.svg").write_bytes(svg)
        widths.append(right - left)
        sums.append(f"{hashlib.sha256(svg).hexdigest()}  public/surah-names/{n:03d}.svg")

    manifest = {
        "$comment": "Written by scripts/surah-calligraphy.py: the Surah titles' calligraphy in public/surah-names/ (NNN.svg), each as wide as widths[NNN - 1] and as tall as height. Do not edit by hand.",
        "source": {
            "name": "QCF4_QBSML.ttf (QCF_BSML 5.00), King Fahd Glorious Quran Printing Complex",
            "url": SOURCE,
            "sha256": FONT_SHA256,
            "codepoints": "U+F100-U+F171",
        },
        "height": height,
        "widths": widths,
    }
    (ROOT / "content" / "surah-calligraphy.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    )
    (ROOT / "content" / "surah-calligraphy.sha256").write_text("\n".join(sums) + "\n")
    total = sum((out / f"{n:03d}.svg").stat().st_size for n in range(1, 115))
    print(f"114 titles, {total / 1024:.0f} KB, height {height}")


if __name__ == "__main__":
    main()
