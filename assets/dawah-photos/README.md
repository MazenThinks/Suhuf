# Photos of the Dawah section's scholars and shows

Optional. Put a photo here, named as in the list below, and it stands beside the name on the Dawah
pages. Whoever has none keeps the monogram (the first letter of the name): nothing waits for a photo.

- **Name:** the id in `content/dawah/scholars.json` or `shows.json`, for example `amgad-samir.jpg`. The
  English name in the list, spelled exactly so, works too. `.jpg`, `.jpeg`, `.png`, `.webp` and `.avif`
  all work; one file each, and never one picture for two.
- **Size:** 192 x 192 pixels or more. A smaller one is used as it is, and looks soft.
- **Framing:** the face, or the show's mark, near the middle and in the upper part. A photo is cropped
  to a square, centred, and near the top of a tall one. `crops.json` here can name another square:
  `"amgad-samir": [left, top, side]`, in the photo's own pixels.
- **Rights:** the repository is public, so whatever is committed here can be seen and downloaded by
  anyone. Use photos you may publish. If a photo's licence asks for a credit, note it with the photo:
  the credit belongs on the About page.

These files are never served as they are. Nothing changes on the site until they are imported:

```bash
python3 -I scripts/reciter-photos.py --dawah
```

This writes small WebP copies to `public/dawah-photos/` and the list `content/dawah-photos.json`, and
names every file it left out, and why. Commit all three.

## The file names

Written by `python3 -I scripts/reciter-photos.py --dawah --list` from `content/dawah/`.

<!-- list:start -->
| File | Name | الاسم |
|---|---|---|
| `ahmed-amer.jpg` | Ahmed Amer | أحمد عامر |
| `amgad-samir.jpg` | Amgad Samir | أمجد سمير |
| `eh-el-moshkla.jpg` | Eh El Moshkla | إيه المشكلة |
| `ibrahem-emam.jpg` | Dr. Ibrahem Emam | د. إبراهيم إمام |
| `its-the-quran.jpg` | It's The Quran | إنه القرآن |
| `mohamed-elghaleez.jpg` | Mohamed El-Ghaleez | محمد الغليظ |
| `omar-abdelkafy.jpg` | Omar Abdelkafy | عمر عبد الكافي |
| `waie.jpg` | Waie | وعي |
<!-- list:end -->
