# Raw upstream files

Untouched downloads. Never edit these files: `scripts/build-quran-json.mjs` converts them into `content/quran-uthmani.json` and `content/surahs.json`, and `pnpm test` checks that the generated files still match them.

| File | Source | Downloaded | SHA-256 |
|---|---|---|---|
| `quran-uthmani.txt` | [Tanzil](https://tanzil.net/download/): Uthmani text, version 1.1, with pause marks, sajdah signs and rub-el-hizb signs, "Text (with aya numbers)" format. URL: `https://tanzil.net/pub/download/index.php?marks=true&sajdah=true&rub=true&quranType=uthmani&outType=txt-2&agree=true` | 2026-12-13 | `4b91f9e6e8ac645d039e4ed85b3be492e795232a31cd22d668ac58238722e26f` |
| `quran-data.xml` | Tanzil Quran metadata, version 1.0: `https://tanzil.net/res/text/metadata/quran-data.xml` | 2026-12-13 | `8867c1d88191472adec9db694b3cd9f135b1a2ef580574d32cf888dcb22c5c7a` |

Both are licensed CC BY 3.0 by the Tanzil Project. The text's terms: verbatim copies only (changing it is not allowed); the source must be indicated with a link to tanzil.net; the copyright block at the end of `quran-uthmani.txt` must be reproduced in every derived file.

To update: download the same URL again into this folder, run `node scripts/build-quran-json.mjs`, update the table above, and review the diff of the generated files before committing.

Git stores these files as they are, without converting line endings (`.gitattributes`: `content/raw/** -text`), so a checkout on any system has the bytes the SHA-256 above describes. The first commit (2026-12-16) was made before that rule, and its `quran-data.xml` has only LF line endings, which no longer match the recorded SHA-256: commit the original file again from the copy it was downloaded into.
