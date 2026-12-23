"""
Reciters' photos, from the owner's own files (the owner's eighteenth and nineteenth passes): reads
assets/reciter-photos/<reciter code>.jpg (or .jpeg, .png, .webp, .avif; the reciter's English name,
exactly as the catalogue has it, works as well as the code), and writes what the site serves,
public/reciter-photos/<code>.webp and <code>-160.webp, and content/reciter-photos.json, which
lib/reciter-photos.ts reads. It makes no network request. The originals are never served.

Each photo is cropped to a square: as wide as its shorter side, centred, and near the top of a tall
one, where a portrait has its face; assets/reciter-photos/crops.json can name another square for a
reciter, {"<code>": [left, top, side]}, in the photo's own pixels. The square is resized, with
Lanczos, to 640 pixels (or its own size, if smaller: never enlarged) and to 160 pixels, and written
as WebP without the original's metadata. Every photo is used, however small (the owner's nineteenth
pass; the browser scales a small one up smoothly); one under 320 pixels is only marked "small" in
the output. A file is left out only when it can't be read, when its name is no reciter's, or when
the reciter already has one: it is named at the end, and the script then exits with 1.

With --dawah it does the same for the scholars and shows of the Dawah section, by their ids in
content/dawah/ (the thirty-second pass): assets/dawah-photos/<id>.jpg to public/dawah-photos/<id>.webp,
one size, 192 pixels, which is all their pages draw, and content/dawah-photos.json.

It needs Pillow (pip install pillow) and is run by hand, not by the build:

    python3 -I scripts/reciter-photos.py          import every photo in the folder
    python3 -I scripts/reciter-photos.py --list   rewrite the folder's list of file names
    python3 -I scripts/reciter-photos.py --dawah [--list]   the same for the scholars and shows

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
DAWAH = "--dawah" in sys.argv[1:]
SET = "dawah-photos" if DAWAH else "reciter-photos"
WHO = "scholar or show" if DAWAH else "reciter"
FOLDER = ROOT / "assets" / SET
README = FOLDER / "README.md"
CROPS = FOLDER / "crops.json"
OUT = ROOT / "public" / SET
MANIFEST = ROOT / "content" / f"{SET}.json"
TYPES = {".jpg", ".jpeg", ".png", ".webp", ".avif"}
# The sizes written, by the end of the file's name; the first is the one the manifest speaks of.
SIZES = {"": 192} if DAWAH else {"": 640, "-160": 160}
COARSE = 96 if DAWAH else 320
FOCUS = "50% 35%"
LIST = re.compile(r"(<!-- list:start -->\n).*?(<!-- list:end -->)", re.S)


def people() -> dict[str, dict]:
    """Whose photos these can be, by the name of their file."""
    read = lambda path: json.loads((ROOT / "content" / path).read_text(encoding="utf-8"))
    if DAWAH:
        named = [(s["id"], s["name"]) for s in read("dawah/scholars.json")["scholars"]]
        # A show with a channel of its own is followed, and has a face; a series is a list of videos.
        named += [(s["id"], s["title"]) for s in read("dawah/shows.json")["shows"] if s["channels"]]
        return {key: {"en": name["en"] or name["ar"], "ar": name["ar"]} for key, name in named}
    return {entry["reciter"]["code"]: entry["reciter"] for entry in read("reciters.json")["recitations"]}


def write_list() -> None:
    rows = [
        f"| `{code}.jpg` | {person['en']} | {person['ar']} |\n"
        for code, person in sorted(people().items())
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
    return left, top, side


def import_photos() -> None:
    from PIL import Image, ImageOps

    known = people()
    # A file may carry the English name; a name two of them shared would match neither.
    english = [person["en"].lower() for person in known.values()]
    by_name = {r["en"].lower(): code for code, r in known.items() if english.count(r["en"].lower()) == 1}
    crops = json.loads(CROPS.read_text(encoding="utf-8")) if CROPS.exists() else {}
    manifest: dict[str, dict] = {}
    outputs: dict[str, bytes] = {}
    left_out: list[str] = [f"crops.json: no {WHO} has the code {c}" for c in crops if c not in known]
    for path in sorted(FOLDER.iterdir()):
        if path.name in {README.name, CROPS.name} or path.name.startswith("."):
            continue
        code = path.stem.strip().lower()
        code = by_name.get(code, code)
        try:
            if path.suffix.lower() not in TYPES:
                raise ValueError(f"not one of {', '.join(sorted(TYPES))}")
            if code not in known:
                raise ValueError(f"no {WHO} has this name (see the list in README.md)")
            if code in manifest:
                raise ValueError(f"a second photo of {code}")
            with Image.open(path, formats=["JPEG", "PNG", "WEBP", "AVIF"]) as original:
                image = ImageOps.exif_transpose(original).convert("RGBA")
            # Transparent parts on white, as a photo on paper.
            image = Image.alpha_composite(Image.new("RGBA", image.size, "white"), image).convert("RGB")
            left, top, side = square(image.width, image.height, crops.get(code))
        except (ValueError, OSError, Image.DecompressionBombError) as problem:
            left_out.append(f"{path.name}: {problem}")
            continue
        face = image.crop((left, top, left + side, top + side))
        # A small original has been compressed once already: spend a little more on it.
        quality = 80 if side >= COARSE else 88
        for end, most in SIZES.items():
            size, name = min(most, side), f"{code}{end}.webp"
            buffer = io.BytesIO()
            face.resize((size, size), Image.Resampling.LANCZOS).save(
                buffer, "WEBP", quality=quality, method=6
            )
            outputs[name] = buffer.getvalue()
        version = hashlib.sha256(outputs[f"{code}.webp"]).hexdigest()[:8]
        manifest[code] = {"focus": FOCUS, "size": min(SIZES[""], side), "v": version}
        small = " (small)" if side < COARSE else ""
        print(f"{code}: {image.width}×{image.height}, square {side}px{small}")

    OUT.mkdir(parents=True, exist_ok=True)
    for stale in OUT.glob("*.webp"):
        if stale.name not in outputs:
            stale.unlink()
    for name, data in outputs.items():
        (OUT / name).write_bytes(data)
    if not outputs and not any(OUT.iterdir()):
        OUT.rmdir()
    command = "scripts/reciter-photos.py --dawah" if DAWAH else "scripts/reciter-photos.py"
    comment = f"Generated by {command} from assets/{SET}/. Do not edit by hand."
    MANIFEST.write_text(
        json.dumps({"$comment": comment, "photos": dict(sorted(manifest.items()))}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"{len(manifest)} photos of {len(known)}: {SET}")
    if left_out:
        sys.exit("Left out:\n" + "\n".join(f"  {line}" for line in left_out))


if __name__ == "__main__":
    write_list() if "--list" in sys.argv[1:] else import_photos()
