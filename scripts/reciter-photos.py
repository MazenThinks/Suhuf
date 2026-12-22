"""
Reciters' photos (the owner's seventeenth pass): writes public/reciter-photos/<code>.webp and
<code>-160.webp, and content/reciter-photos.json, from content/reciter-photo-sources.json.

Each photo is a freely licensed file on Wikimedia Commons, the one the reciter's Wikidata item
names as their image (P18), chosen and checked by hand: its licence (CC0, CC BY, CC BY-SA or
public domain), its photographer, its size, and that it shows the reciter. The sources file keeps,
for each, the file, its original's SHA-256, its author and licence, and the square crop (in the
original's pixels) that frames the face. The script downloads each original (or reads it from the
cache folder), refuses one with another SHA-256, crops the square, and resizes it, with Lanczos,
to 640 pixels (or the crop's own size, if smaller: never enlarged; a crop under 320 pixels is
refused as too coarse) and to 160 pixels, written as WebP without the original's metadata.
Wikimedia asks automated clients not to fetch many originals at once: the script waits between
downloads and retries patiently when it is asked to slow down (HTTP 429). A crop and a resize are
an adaptation: the About page says so, under the original's own licence (CC BY-SA's share-alike
included).

It needs Pillow (pip install pillow) and is run by hand, not by the build:

    python3 -I scripts/reciter-photos.py [cache folder]

The cache folder (by default node_modules/.cache/reciter-photos) keeps the originals between runs.
content/reciter-photos.json, read by the site (lib/reciter-photos.ts), holds for each reciter
the large file's size, and the first characters of its SHA-256, which the site puts in the photo's
address so a replaced photo is fetched anew; tests/reciter-photos.test.ts checks the files against
it and every photo against its source.
"""

import hashlib
import io
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "content" / "reciter-photo-sources.json"
OUT = ROOT / "public" / "reciter-photos"
MANIFEST = ROOT / "content" / "reciter-photos.json"
LARGE, SMALL, FLOOR = 640, 160, 320
USER_AGENT = "SuhufReciterPhotos/1.0 (non-commercial Quran website build script; https://github.com/MazenThinks/Suhuf)"


def original(entry: dict, cache: Path) -> bytes:
    name = hashlib.sha256(entry["original"].encode()).hexdigest()[:16] + Path(entry["original"]).suffix
    path = cache / name
    if path.exists():
        data = path.read_bytes()
    else:
        request = urllib.request.Request(entry["original"], headers={"User-Agent": USER_AGENT})
        for attempt in range(30):
            try:
                with urllib.request.urlopen(request, timeout=60) as response:
                    data = response.read()
                break
            except urllib.error.HTTPError as error:
                if error.code != 429 or attempt == 29:
                    raise
                time.sleep(60)
        path.write_bytes(data)
        time.sleep(5)
    digest = hashlib.sha256(data).hexdigest()
    if digest != entry["sha256"]:
        sys.exit(f"{entry['reciter']}: {entry['original']} has SHA-256 {digest}, not {entry['sha256']}")
    return data


def main() -> None:
    cache = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "node_modules" / ".cache" / "reciter-photos"
    cache.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    sources = json.loads(SOURCES.read_text(encoding="utf-8"))
    manifest: dict[str, dict] = {}
    written: set[str] = set()
    for entry in sources["photos"]:
        code = entry["reciter"]
        image = Image.open(io.BytesIO(original(entry, cache)))
        image = ImageOps.exif_transpose(image).convert("RGB")
        left, top, side = entry["crop"]
        if left < 0 or top < 0 or left + side > image.width or top + side > image.height:
            sys.exit(f"{code}: the crop {entry['crop']} is outside the {image.width}×{image.height} photo")
        if side < FLOOR:
            sys.exit(f"{code}: the crop is {side}px, under {FLOOR}px")
        square = image.crop((left, top, left + side, top + side))
        large = min(LARGE, side)
        version = ""
        for size, name, quality in ((large, f"{code}.webp", 80), (SMALL, f"{code}-160.webp", 82)):
            buffer = io.BytesIO()
            square.resize((size, size), Image.Resampling.LANCZOS).save(
                buffer, "WEBP", quality=quality, method=6
            )
            (OUT / name).write_bytes(buffer.getvalue())
            written.add(name)
            if size == large:
                version = hashlib.sha256(buffer.getvalue()).hexdigest()[:8]
        manifest[code] = {"focus": entry["focus"], "size": large, "v": version}
        print(f"{code}: {image.width}×{image.height}, crop {side}px")
    for stale in OUT.glob("*.webp"):
        if stale.name not in written:
            stale.unlink()
    MANIFEST.write_text(
        json.dumps(
            {
                "$comment": "Generated by scripts/reciter-photos.py from content/reciter-photo-sources.json. Do not edit by hand.",
                "photos": dict(sorted(manifest.items())),
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"{len(manifest)} photos")


if __name__ == "__main__":
    main()
