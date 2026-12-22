"""
Reciters' photos, from the owner's own files (the owner's eighteenth pass): reads
assets/reciter-photos/<reciter code>.jpg (or .jpeg, .png, .webp), and writes what the site serves,
public/reciter-photos/<code>.webp and <code>-160.webp, and content/reciter-photos.json, which
lib/reciter-photos.ts reads. It makes no network request. The originals are never served.

Each photo is cropped to a square: as wide as its shorter side, centred, and near the top of a tall
one, where a portrait has its face; assets/reciter-photos/crops.json can name another square for a
reciter, {"<code>": [left, top, side]}, in the photo's own pixels. The square is resized, with
Lanczos, to 640 pixels (or its own size, if smaller: never enlarged) and to 160 pixels, and written
as WebP without the original's metadata. A square under 320 pixels is too coarse and is left out;
so is a file whose name is no reciter's. Every file left out is named at the end, and the script
then exits with 1: that reciter keeps the monogram.

It needs Pillow (pip install pillow) and is run by hand, not by the build:

    python3 -I scripts/reciter-photos.py          import every photo in the folder
    python3 -I scripts/reciter-photos.py --list   rewrite the folder's list of file names

The manifest holds, for each reciter, the large file's size, where the face is, and the first
characters of its SHA-256, which the site puts in the photo's address so a replaced photo is
fetched anew; tests/reciter-photos.test.ts checks the files against it.
"""

import hashlib
import io
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FOLDER = ROOT / "assets" / "reciter-photos"
README = FOLDER / "README.md"
CROPS = FOLDER / "crops.json"
CATALOG = ROOT / "content" / "reciters.json"
OUT = ROOT / "public" / "reciter-photos"
MANIFEST = ROOT / "content" / "reciter-photos.json"
TYPES = {".jpg", ".jpeg", ".png", ".webp"}
LARGE, SMALL, FLOOR = 640, 160, 320
FOCUS = "50% 35%"
LIST = re.compile(r"(<!-- list:start -->\n).*?(<!-- list:end -->)", re.S)


def reciters() -> dict[str, dict]:
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    return {entry["reciter"]["code"]: entry["reciter"] for entry in catalog["recitations"]}


def write_list() -> None:
    rows = [
        f"| `{code}.jpg` | {reciter['en']} | {reciter['ar']} |\n"
        for code, reciter in sorted(reciters().items())
    ]
    table = "| File | Name | الاسم |\n|---|---|---|\n" + "".join(rows)
    text = README.read_text(encoding="utf-8")
    README.write_text(LIST.sub(lambda m: m[1] + table + m[2], text), encoding="utf-8")
    print(f"{len(rows)} names in {README.relative_to(ROOT)}")


def square(width: int, height: int, crop: list[int] | None) -> tuple[int, int, int]:
    if crop:
        left, top, side = crop
        if min(left, top) < 0 or side <= 0 or left + side > width or top + side > height:
            raise ValueError(f"its crop {crop} is outside the {width}×{height} photo")
    else:
        side = min(width, height)
        left, top = (width - side) // 2, (height - side) // 10
    if side < FLOOR:
        raise ValueError(f"its square is {side}px, under {FLOOR}px")
    return left, top, side


def import_photos() -> None:
    from PIL import Image, ImageOps

    known = reciters()
    crops = json.loads(CROPS.read_text(encoding="utf-8")) if CROPS.exists() else {}
    manifest: dict[str, dict] = {}
    outputs: dict[str, bytes] = {}
    left_out: list[str] = [f"crops.json: no reciter has the code {c}" for c in crops if c not in known]
    for path in sorted(FOLDER.iterdir()):
        if path.name in {README.name, CROPS.name} or path.name.startswith("."):
            continue
        code = path.stem.lower()
        try:
            if path.suffix.lower() not in TYPES:
                raise ValueError(f"not one of {', '.join(sorted(TYPES))}")
            if code not in known:
                raise ValueError("no reciter has this name (see the list in README.md)")
            if code in manifest:
                raise ValueError(f"a second photo of {code}")
            with Image.open(path, formats=["JPEG", "PNG", "WEBP"]) as original:
                image = ImageOps.exif_transpose(original).convert("RGBA")
            # Transparent parts on white, as a photo on paper.
            image = Image.alpha_composite(Image.new("RGBA", image.size, "white"), image).convert("RGB")
            left, top, side = square(image.width, image.height, crops.get(code))
        except (ValueError, OSError, Image.DecompressionBombError) as problem:
            left_out.append(f"{path.name}: {problem}")
            continue
        face = image.crop((left, top, left + side, top + side))
        large = min(LARGE, side)
        for size, name, quality in ((large, f"{code}.webp", 80), (SMALL, f"{code}-160.webp", 82)):
            buffer = io.BytesIO()
            face.resize((size, size), Image.Resampling.LANCZOS).save(
                buffer, "WEBP", quality=quality, method=6
            )
            outputs[name] = buffer.getvalue()
        version = hashlib.sha256(outputs[f"{code}.webp"]).hexdigest()[:8]
        manifest[code] = {"focus": FOCUS, "size": large, "v": version}
        print(f"{code}: {image.width}×{image.height}, square {side}px")

    OUT.mkdir(parents=True, exist_ok=True)
    for stale in OUT.glob("*.webp"):
        if stale.name not in outputs:
            stale.unlink()
    for name, data in outputs.items():
        (OUT / name).write_bytes(data)
    if not outputs and not any(OUT.iterdir()):
        OUT.rmdir()
    comment = "Generated by scripts/reciter-photos.py from assets/reciter-photos/. Do not edit by hand."
    MANIFEST.write_text(
        json.dumps({"$comment": comment, "photos": manifest}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"{len(manifest)} photos of {len(known)} reciters")
    if left_out:
        sys.exit("Left out:\n" + "\n".join(f"  {line}" for line in left_out))


if __name__ == "__main__":
    write_list() if sys.argv[1:] == ["--list"] else import_photos()
