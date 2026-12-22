# Suhuf — Technical Architecture

**Status:** Approved by the owner on 2026-12-13. Updated the same day with Phase 1 findings (appendix A), the owner's Phase 1 and Phase 2 decisions (§15), the scaffold, Biome, the design review page and the 404 page. Items marked *pending* wait on the phone tests, which the owner deferred to the phases that depend on them (roadmap, Phase 1).
**Last updated:** 2026-12-13

---

## 1. Summary

Suhuf is a statically exported Next.js site hosted on Cloudflare Pages. Every public page is pre-rendered to HTML at build time, which gives search engines real content and gives visitors a fast first paint. Everything interactive (audio, bookmarks, search) runs in the browser. The Arabic Quran text is bundled with the site. Translations, audio, timings and reciter data come from a small set of free sources, each behind its own adapter. There is no backend, no database and no paid service.

---

## 2. Stack

Versions are the ones verified in Phase 1 (spike S6). Pin them at scaffold time.

| Concern | Choice | Notes |
|---|---|---|
| Runtime | **Node.js 26 LTS** | Corepack no longer ships with Node 25+, so pnpm is installed with `npm i -g pnpm`. |
| Framework | **Next.js 16.5 (App Router, Turbopack)**, `output: 'export'`, **`trailingSlash: true`** | `trailingSlash` makes every page `…/index.html`, which every static host serves the same way. Without it the export contains both `ar.html` and an `ar/` folder, and hosts disagree on `/ar`. |
| Language | **TypeScript 7.0 (`strict`)** | Verified: `next build` type-checks with TS 7. |
| UI | **React 19.3** | |
| Styling | **Tailwind CSS v4** + CSS variables + logical properties | |
| Components | **shadcn/ui**, copied into the repo | |
| Client state | **Zustand 5.1** | The reader's preferences (§7), saved with its `persist` middleware. |
| Network cache | **TanStack Query 5.108** | Translations and Tafsir in the reader: one client per tab, loaded on demand, only when a translation is shown or the Tafsir opens (budget, §9). |
| Audio | **Native `HTMLAudioElement` + Media Session API**, owned by a **module-level singleton outside the React tree** | Verified necessary: changing language re-mounts the `[locale]` layout, which stops any `<audio>` rendered by React. A module-level engine kept playing through Surah navigation and a language switch. |
| Saved data | **Dexie 4.4** over IndexedDB | Loaded on demand, with My Library's actions (Phase 7: bookmarks, playlists, listening history). Offline copies of translations (Phase 10) are its next use. |
| i18n | **next-intl 4.17** | Works with static export through `[locale]` + `generateStaticParams` + `setRequestLocale`. |
| Content validation | **Zod**, build/test scripts only | |
| PWA | **Serwist 9.6** (now has a Turbopack plugin), evaluated in Phase 10; fallback: a small hand-written service worker | A hand-written worker was verified in S6: a visited page reloads offline. |
| Icons | **Lucide** (ISC) | |
| Tests | **Vitest**, **Playwright 1.66**, **@axe-core/playwright** | Playwright drives installed Edge (Chromium), Firefox and WebKit. WebKit on Windows cannot play MP3, so audio tests on WebKit need a Mac or a real iPhone. |
| Lint and format | **Biome 2.6** (`pnpm lint`, `pnpm lint:fix`), recommended rules plus its Next.js and React rule sets | ESLint is not possible: `typescript-eslint` and `eslint-config-next` require TypeScript < 6.1, and Next 16 removed `next lint`. Next's docs list Biome as the supported alternative. Markdown is left unformatted (it would rewrite the docs' tables). Each rule suppression in the code says why. |
| Package manager | **pnpm 12** | Versions pinned exactly. pnpm 12 runs no dependency install scripts unless allowed; `pnpm-workspace.yaml` records each decision (both current ones are denied: the packages ship prebuilt binaries). Its minimum-release-age check stays on: pick a version at least a day old rather than adding an exception. |
| Hosting | **Cloudflare Pages**, free plan, `*.pages.dev` until a domain is chosen | |

### Alternatives considered

- **Vite + React SPA:** no pre-rendered HTML; SEO needs extra tooling.
- **Astro with islands:** keeping one audio player alive across navigations is harder.
- **SvelteKit:** strong, but React has the larger pool of accessible primitives.
- **Howler.js:** for long streamed files it runs in HTML5 mode, i.e. the native element we already use.
- **Vercel Hobby / Netlify free:** Vercel Hobby forbids commercial use and caps bandwidth; Netlify's free plan is metered. Netlify remains a drop-in fallback.
- **Firebase / Supabase:** would add a backend we don't need.

---

## 3. Content sources

All terms and behaviors below were checked on 2026-12-13. "CORS OK" means the browser can read the response from our domain, which is required for API calls and for saving audio offline. Playback itself never needs CORS.

| Data | Source | Terms | Verified behavior | How we use it |
|---|---|---|---|---|
| Arabic Uthmani text | [Tanzil](https://tanzil.net/download/) TXT (Uthmani 1.1, pause, sajdah and rub-el-hizb marks) | CC BY 3.0. No changes. Credit Tanzil, link tanzil.net, and **reproduce Tanzil's copyright block in every derived file**. | 114 Surahs, 6,236 Ayahs, all counts match Tanzil metadata. 33 distinct combining marks/signs used. | Converted to JSON at build with the license block embedded; checksummed. |
| Quran divisions | Tanzil metadata `quran-data.xml` (version 1.0), the same download as the Surah metadata | CC BY 3.0, as above | 30 Juz', 240 quarters of a Hizb (rub'), 604 pages of the Madina Mushaf (*the pages, since the owner's twelfth pass, from the printed lines: next row*). The text carries a rub el hizb sign (U+06DE) on 199 Ayahs: with the 41 quarters that begin a Surah (no sign there) that is all 240. Every sign matches a quarter start except one: quarter 106 is 15:50 in the metadata, while the text's sign is on 15:49 ("نَبِّئْ عِبَادِىٓ"), where the Madina Mushaf begins it. Each Juz' begins with quarter 8n-7 (checked). | `content/quran-divisions.json` (built by `build-quran-json`): starts only, as [surah, ayah]; a division ends where the next begins. Quarter 106 follows the text's sign (the reader sees it there); any other disagreement fails the build. Used by the player (Juz', Hizb, Half Hizb, quarter, page) and the Surah index (Hizb). |
| Printed lines and page divisions (owner's twelfth pass, 2026-12-21; the owner chose this source over the QCF page fonts) | [zonetecde/mushaf-layout](https://github.com/zonetecde/mushaf-layout), branch `v2`, `mushaf/QPC2/page-001.json` to `page-604.json` at commit `d826d1b6` (2026-12-07; SHA-256 of the 604 files read in order `ffef9d58a62b0153…b40da703ca4`): the King Fahd Complex's Madinah Mushaf as printed today (Quran.com's QPC V2 layout), compiled from Quran.com's API | The repository is ISC (its `package.json`; it has no licence file). The layout itself is the King Fahd Complex's, as Quran.com serves it. Only positions are taken (which word begins each line, where each Surah's title and Basmala stand), never its text, glyph codes or fonts. **For the owner to confirm before launch (§15)**, with the Complex's terms for its digital Mushaf (row above). | 604 pages of 15 lines (8 on pages 1 and 2): 9,046 lines, 8,820 of text, 114 titles, 112 Basmalas. Counted as the reader groups Tanzil's words (a pause mark or the sajdah sign with its word, ۞ with the next; Quran.com writes "بَعْدَ مَا" at 2:181, 8:6 and 13:37 as one word, and 37:130's "إِلْ يَاسِينَ" as one), all 6,236 Ayahs are placed word for word, each end-of-Ayah sign once, on the line the print puts it (573 lines begin with one). Matches the owner's PDF of the printed Mushaf (Mushaf page = PDF page − 3) line for line on pages 5, 50, 69, 121, 586 and 604, and the owner's Quran.com screenshot (page 5). Its pages begin as Tanzil's page metadata (an earlier printing) does on 579 of 604; the other 25 begin at another Ayah: pages 121–123 (5:78, 5:84, 5:91; Tanzil one Ayah earlier), 145 (6:131; Tanzil 6:132), 532–534 (55:19, 55:42, 55:70), 565, 568, 570, 576, 584 (68:17, 69:36, 70:41, 74:19, 79:17), 586 (80:41; Tanzil 81:1), 588–600 (83:5, 83:34, 84:25, 87:11, 88:23, 89:23, 90:19, 92:10, 94:3, 96:13, 98:6, 100:6). Where a Surah's title is a page's last line (20 Surahs, the first An-Nisa' on page 76), its Basmala begins the next page. | Off-line, by hand: `scripts/mushaf-layout.mjs <clone>` checks the files' SHA-256 and writes `content/mushaf-lines.json` (each page's lines: `"title"`, `"basmala"` or `[surah, ayah, word]`, the word counted from 0 after a Surah's Bismillah heading; equal to the Ayah's word count where the line begins with its end-of-Ayah sign). `build-quran-json` takes the page divisions from its first line of text on each page. `lib/quran.ts` gives each page's segments their line starts (`breaks`), in the HTML and the chunk files, and fails the build if they disagree with the page's Ayahs; `tests/mushaf-layout.test.ts` checks the file against Tanzil's text, `verify-quran-export` the chunk files against it. Mushaf flow shows them where a printed line fits (design system §5). A Surah's title is shown with its Surah, at the top of the next page, where the print ends a page with it. Credited on the About page (positions only; the text is Tanzil's). |
| Translations | [Al-Quran Cloud](https://alquran.cloud) `api.alquran.cloud/v1` | Translations remain the translators' copyright; credit the translator by name. Soft per-IP rate limit. | CORS OK. 124 translation editions, 17 English, including `en.sahih` (Saheeh International). Responses carry `Cache-Control: max-age=86400` and an ETag. | Fetched per Surah on demand (`GET /surah/{n}/{edition}`), each response checked (Ayah count, numbering) and shown exactly as received. Cached by the browser's HTTP cache and, for the visit, in TanStack Query's memory cache; an IndexedDB copy for offline reading comes with Phase 10. The editions offered are a reviewed snapshot, `content/translations.json` (`pnpm content:translations`): 117 text translations in 47 languages, English first; audio editions and `quran-buck` (a transliteration) left out. Default: Saheeh International. |
| Tafsir (text) | Al-Quran Cloud | As above | 6 Arabic editions: `ar.muyassar` (King Fahd Complex), `ar.jalalayn`, `ar.qurtubi`, `ar.miqbas`, `ar.waseet`, `ar.baghawi`. **No Ibn Kathir, no English Tafsir.** | v1: Al-Muyassar only (approved 2026-12-13): fetched per Surah when a reader first opens a Tafsir, credited in the dialog. Checked 2026-12-13: all 114 Surahs and 6,236 Ayahs, none empty. See spec §4.2. |
| Reciter catalog, whole-Surah audio, timings | [mp3quran.net **API v4**](https://docs.mp3quran.net) `api.mp3quran.net/v4` | No terms of use published. Documented: 600 requests/min per IP, ETag caching. | CORS OK on API and audio. 300 recitations, 245 reciters; **270 recitations have Ayah timings**, 164 of them complete Hafs recitations. Audio URLs redirect to `cdn.mp3quran.net`, accept Range requests (206, checked again in Phase 5), and "the file at a URL never changes". Timings: `/recitations/{code}/surahs/{n}/ayah-timings`, `Cache-Control: max-age=86400`, 404 `not_found` when there are none. **Encoding (Phase 5):** most files are constant bitrate; 25 of the 236 recordings offered have VBR files (Xing or VBRI header), in which browsers place a seek only approximately (§6). | Snapshot `content/reciters.json` (`pnpm content:reciters`, reviewed before use; catalogue version 19, 2026-12-13): **236 recordings in Hafs an Asim alone, by 220 reciters**, since the reader shows Tanzil's Hafs text and the timings number Ayahs by the recording's own riwayah. Per recording: codes (never ids), names in Arabic and English, style, audio base, covered and timed Surahs as ranges (timed means the Surah's published timings pass `validateTimings`: every timed Surah was fetched and checked on 2026-12-14, `source.timingsVerified`; 225 recordings keep timings, 137 of them not for every Surah, 20,821 Surah timings in all; 956 were dropped, 868 because an Ayah comes back after another, a reciter going back over a passage, and 88 marked incomplete), optional EveryAyah folder, and `vbr` (the script probes each recording's first, middle and last file). Refreshed only by re-running the script. Audio streamed directly (`{base}{surah:03d}.mp3`). Timings fetched per Surah when it plays, validated before use (§6), kept for the visit. |
| Per-Ayah audio | [EveryAyah](https://everyayah.com) `everyayah.com/data/{folder}/{SSSAAA}.mp3` | No formal terms found. | Audio files: CORS OK, Range OK. Catalog file `data/recitations.js` (79 folders): **no CORS**, so it is read at build time. Ayah-1 files **exclude** the Bismillah, and many folders have **no** `bismillah.mp3` (Minshawi, Abdul Basit, Sudais, Basfar and others, checked 2026-12-13). | Per-Ayah mode (§6), for 8 folders matched by hand to the same reciter and style on mp3quran, each with its own `bismillah.mp3` (Alafasy, Husary, Shuraym, Ghamdi, Hudhaify, Ash-Shaatree, Hani Rifai, Ali Jaber); `snapshot-reciters` checks each folder's Bismillah, first and last file. |
| Per-Ayah audio (alternate) | `cdn.islamic.network` (URLs returned by Al-Quran Cloud's API) | Al-Quran Cloud terms | **No CORS** (preflight returns 403). Plays, cannot be saved offline. | Not used in v1. Possible stream-only fallback. |
| Word timings for EveryAyah files | [`cpfair/quran-align`](https://github.com/cpfair/quran-align) release 2016-11-24 | CC BY 4.0 | 12 EveryAyah reciters (Alafasy included), ~2.3 MB each. | Optional; not needed for v1 (Ayah-level highlighting only). |
| Surah title calligraphy (owner's ninth pass, 2026-12-20) | King Fahd Glorious Quran Printing Complex: `QCF4_QBSML.ttf` ("QCF_BSML" 5.00), the Surah-header font of its digital Madinah Mushaf (QCF V4), from [nuqayah/qpc-fonts](https://github.com/nuqayah/qpc-fonts) at 8a4f39d (`mushaf-v4-hafs/`; SHA-256 `5ecd75d7…7726345`) | The Complex's published usage rights for its free digital Mus'haf al-Madinah ("Adobe Illustrator files, PDF files, High quality images, True Type Font"): free use "in websites, software, and other similar intermediates", among others; Mushaf printing in the Kingdom and imports for sale stay with the Complex. Read in a third party's full copy ([quran-ws/quran-assets](https://github.com/quran-ws/quran-assets), `sources/licenses/mushaf-hafs-madinah-mumtaza.txt`); the Complex's own page (dm.qurancomplex.gov.sa/copyright-2/) is unreachable from the build machine. The font's name table: "King Fahad Complex, All rights reserved." The npm package `quran-qcf4` adds its own caution against redistributing the files. **For the owner to confirm at the source before launch** (§15). | U+F100–U+F171 hold the 114 Surah titles in order, "سُورَةُ" and the name as one glyph each, with harakat and ornaments. Checked against Tanzil's names by eye, all 114. | Off-line, by hand: `scripts/surah-calligraphy.py` copies each glyph's outlines unchanged into `public/surah-names/NNN.svg` (one shared vertical frame; exact relative path commands), with `content/surah-calligraphy.json` (source, widths) and `.sha256` (checked by a unit test). Shown only as each Surah's title, as a CSS mask in the text colour; credited on the About page. Never in print. |
| Reciters' photos (owner's eighteenth and nineteenth passes, 2026-12-22; Wikimedia Commons in the seventeenth, removed) | The owner's own files, in `assets/reciter-photos/`, each named by its reciter's code or exact English name (`mishary-alafasy.jpg`; .jpg, .jpeg, .png, .webp or .avif); the folder's README lists all 220 | The owner's to confirm for each photo (below) | None: nothing is fetched, at build time or at runtime | Cropped to a square and resized by `scripts/reciter-photos.py` (run by hand) into `public/reciter-photos/` (WebP, up to 640px and up to 160px, never enlarged), with `content/reciter-photos.json`. The originals are committed, never served. 163 of 220 reciters (170 in the nineteenth pass, before the duplicates went); the others have the monogram. |
| Dawah videos | YouTube | YouTube Terms of Service | Channel RSS (no key) lists the latest 15 videos; **no CORS**, so it is read at build time. oEmbed has CORS. Embeds via `youtube-nocookie.com` played in a real browser. | Owner-approved JSON (§12). Click-to-play embeds. |

**Reciters' photos: the owner's own.** The 11 photos taken from Wikimedia Commons in the seventeenth pass, their sources file, their credits on the About page and the script that fetched them were removed in the eighteenth, at the owner's request (they remain in Git's history). What draws a photo stays: `lib/reciter-photos.ts`, `ReciterAvatar` and the player's `PlayerPhoto`. How a photo gets in:

1. The owner puts it in `assets/reciter-photos/` under its reciter's code or exact English name. `python3 -I scripts/reciter-photos.py --list` rewrites the README's list after a change to the catalogue; a unit test fails while the two differ, if a file there has no reciter's name, or if a file there hasn't been imported.
2. `python3 -I scripts/reciter-photos.py` crops each to a square (as wide as the shorter side, centred, near the top of a tall photo; `crops.json` there names another square), writes both sizes and the manifest, and lists what it left out and why (an unknown name, a second photo of one reciter, not a readable picture). Size leaves nothing out (the owner's nineteenth pass): a small photo is served at its own size.
3. The build serves them. The manifest carries the start of each file's SHA-256, put in the photo's address, so a replaced photo is fetched anew.

- *Rights:* the repository is public, so an original committed there is published, as its copy on the site is. The owner confirms that each may be; one whose licence asks for a credit gets it on the About page before it goes live. A reciter who objects has the photo taken down (§14).

*The owner's review before launch (2026-12-22).* All 170 files were readable, and all were used, as the owner asked. Found while framing them, for the owner to settle:

- **Seven pictures were filed under two reciters each** (compared as pictures, some with the background changed). In the twentieth pass (2026-12-22), as the owner asked, one copy of each was deleted, and that reciter has the monogram. Nothing in the files says who is pictured, and nobody was identified from a face, so a rule chose, **and the owner should confirm it**: kept is the reciter on mp3quran's lower-numbered file server, taken as the longer published, since a search for a lesser-known name more easily returns a better-known person's photo; where both are on the same server (the third pair), the larger file. A search of the other photos, mirrored ones too, found no more.

  | Kept | Deleted |
  |---|---|
  | `abdulwali-arkani` (server 6) | `abdulmajeed-arkani` (7) |
  | `ali-hudhaifi` (9) | `ahmad-deeban` (16) |
  | `muhammad-burhaji` (16) | `abdullah-qarafi` (16) |
  | `othman-ansari` (11) | `nasser-majed` (14) |
  | `ibrahim-akhdar` (6) | `issa-sanankoua` (16) |
  | `abdulaziz-ahmad` (11) | `saleh-shamrani` (16) |
  | `salah-bukhatir` (8) | `muhammad-shah` (12) |

  Where the picture is the other reciter's, rename the file kept to that reciter's code and run the script; the deleted files are in Git's history (`2df2ed6`).
- **`abdullah-juhani`** carries, in its corner, the four-pointed mark that Google's Gemini puts on pictures it makes or edits: use a real photograph if it is one of those.
- **Rights:** no source or licence came with the files. Some carry a website's name or mark (`ali-abuhashim`, `ahmad-suwailem`, `badr-turki`).

**mp3quran.net v4 vs v3: v4 chosen.** v4 has permanent reciter/recitation codes, explicit Bismillah (`ayah 0`) and isti'adha (`ayah -1`) timing entries, a `has_ayah_timings` flag and Surah coverage per recitation, documented errors, caching and rate limits. v3 keeps working and is the documented fallback; the adapter isolates the choice.

**Timing data facts (v4):** entries are `[ayah, start_ms, end_ms]` in milliseconds from the start of the file, verified against real file durations (Surah 1, 112, and Al-Baqarah at 2 h 5 min). Pauses between Ayahs have no entry. Word and letter timings exist for some recitations; mp3quran says they "are produced automatically and can be wrong" and asks apps to show a notice. The docs also note up to 50 ms of decoder variance.

**Quran Foundation (Quran.com) API: not used in v1.** It requires OAuth2 client credentials (a secret that can't live in a browser) and an approval process. It would be the route to Ibn Kathir and English Tafsir later; see spec §4.2.

---

## 4. Repository layout

```
/
  CLAUDE.md
  README.md
  .gitignore
  docs/
  content/                          # source-of-truth data
    raw/                            # untouched upstream downloads (Tanzil TXT and metadata XML), with a README of their provenance and checksums
    site.json                       # site settings: contact email, default reciter and translation
    surahs.json                     # generated from raw/quran-data.xml: names, type, order, Ayah count, Juz' and Hizb span
    quran-divisions.json            # generated from raw/: where each Juz', quarter of a Hizb and Mushaf page begins (§3)
    quran-uthmani.json              # generated from raw/, includes Tanzil's license block, never edited by hand
    mushaf-lines.json               # written by scripts/mushaf-layout.mjs: where each line of the printed Mushaf's 604 pages begins, as places in Tanzil's text (§3; owner's twelfth pass)
    credits.json                    # sources, fonts and icons credited on the About page, in every language
    translations.json               # snapshot of Al-Quran Cloud's translation and Tafsir editions offered in the reader
    reciters.json                   # snapshot: Hafs recordings from mp3quran v4 (codes, names, coverage, timed Surahs, VBR) + matched EveryAyah folders
    featured.json                   # the owner's ordered lists: featured reciters (codes from reciters.json) for the home page and the library
    surah-calligraphy.json          # written by scripts/surah-calligraphy.py: the Surah titles' source (the King Fahd Complex's QCF V4 header font, §3) and each title's width
    surah-calligraphy.sha256        # the SHA-256 of each public/surah-names/ file (tests/surah-calligraphy.test.ts)
    reciter-photos.json             # written by scripts/reciter-photos.py: which reciters have a photo, its size and a version for the URL
    dawah/
      speakers.json
      categories.json
      series.json
      videos.json
      candidates/                   # generated suggestions for the owner, never rendered
  assets/
    reciter-photos/                 # the owner's own photos, named by reciter, crops.json (hand-set squares) and a README with the 220 names; never served as they are (§3)
  public/
    icons/
    surah-names/                    # 001.svg … 114.svg: each Surah's title in the Complex's calligraphy (one path; 475 KB gzip in all, one loaded per banner drawn)
    reciter-photos/                 # {code}.webp (up to 640px) and {code}-160.webp: the reciters' photos, from assets/reciter-photos/
  scripts/
    build-quran-json.mjs            # Tanzil TXT → JSON, verifies counts and checksums; Juz' starts into surahs.json; divisions checked against the text's rub el hizb signs; pages from content/mushaf-lines.json
    snapshot-translations.mjs       # Al-Quran Cloud edition list → translations.json (reviewed before use)
    verify-quran-export.mjs         # after next build: every Ayah in out/ equals Tanzil's text (§5.1)
    surah-calligraphy.py            # by hand, not by the build (needs fontTools): the QCF V4 header font → public/surah-names/ and content/surah-calligraphy.*; refuses any other font file
    reciter-photos.py               # by hand, not by the build (needs Pillow): assets/reciter-photos/ → public/reciter-photos/ and content/reciter-photos.json; no network; --list rewrites the folder's list of names
    mushaf-layout.mjs               # by hand, not by the build (needs a clone of the source at the pinned commit): the printed Mushaf's QPC2 lines → content/mushaf-lines.json (§3); refuses any other files
    snapshot-reciters.mjs           # mp3quran v4 + EveryAyah catalogs → reciters.json, probing each recording's encoding (reviewed before use)
    dawah-candidates.mjs            # YouTube RSS → candidates/{speaker}.json
    validate-content.mjs            # Zod validation + cross-references + embeddability check
    serve-out.mjs                   # serves out/ like Cloudflare Pages (e2e tests, local checks)
    fix-export-segments.mjs         # Windows workaround for a Next 16.5 export bug (§12)
  src/
    app/
      globals.css                   # design tokens + Tailwind theme
      global-not-found.tsx          # bilingual 404, exported as 404.html (outside both root layouts)
      (chooser)/                    # "/" language chooser, its own root layout
      [locale]/                     # root layout with lang/dir; all public pages below
        quran/layout.tsx            # the Quran workspace around every Quran page (stays mounted between Surahs)
        quran/page.tsx              # the Mushaf from page 1 (its first three pages in the HTML)
        quran/surahs/page.tsx       # Surah index
        quran/[surah]/page.tsx      # the Mushaf opened at a Surah (that Surah's pages in the HTML), one static page per Surah and language (228)
        reciters/page.tsx           # reciters library: featured row, search, all reciters by letter
        reciters/[reciter]/page.tsx # one static page per reciter and language (440), by mp3quran's reciter code
        library/page.tsx            # My Library: a static frame, filled from IndexedDB in the browser
        design/page.dev.tsx         # design review page, dev server only (below)
      data/mushaf/[file]/route.ts   # the Mushaf's text in 61 static files of ten pages (/data/mushaf/1.json…), with Tanzil's copyright block
    components/
      ui/                           # primitives: Button, IconButton, Notice, SkeletonLines, SegmentedControl; toast.tsx (the site's one status region, `say()`); hint.tsx (a short guide, closed for good once dismissed)
      quran/                        # Ayah block, Bismillah heading, Surah row, Quran credits; ayah-view.tsx: the three display modes (client); ayah-text.tsx: Ayah words with signs kept on their word's line; surah-index.tsx; mushaf-reader.tsx (the reader: the window of pages, jumps, the place, actions), surah-banner.tsx (each Surah's title: the ornamental banner and the calligraphy as a mask, 2026-12-20), mushaf-view.tsx (the pages in the three display modes), use-mushaf-lines.ts (Mushaf flow's line filling: which paragraphs to fill and when, 2026-12-20), reader-place-script.tsx (the place set before hydration), translation-source.tsx (TanStack Query and the translations catalog, loaded when a translation is shown), reader-settings.tsx and tafsir-dialog.tsx (client, loaded on first use); ayah-view.tsx is the per-Surah view kept for the design page
      reciters/                     # reciter row, monogram and featured tiles (server); reciter-index.tsx (search, client); reciter-recordings.tsx (a reciter's recordings and Surahs with play, queue and add to a playlist, client); sheikh-list.tsx (the Sheikhs by name, with search); reciter-picker.tsx (who recites: the Sheikh, *Recording*, and the list, behind a dropdown named for the Sheikh in the player bar since the eleventh pass; in the player bar's expansion and on the index, 2026-12-20); index-reciter.tsx (the index's "Recited by … · Change" and its card)
      workspace/                    # the Quran workspace (client): quran-workspace.tsx (the Surahs column and drawer, in the /quran layout; *since the owner's thirteenth pass, 2026-12-21,* the Surahs dock: a handle at the window's start edge from 900px, the panel floating out from it, or docked as the column from 1440px), panel-toggle.tsx (the toolbar's Surahs button, below 900px), surahs-panel.tsx (the panel's contents, loaded on demand). The Reciters panel (reciters-panel.tsx), its column and drawer, "Focus on the text" and the index's chip went in the owner's ninth pass (2026-12-20)
      library/                      # My Library (client): bookmark-button, playlist-dialog (loaded on first use), library-view, playlists, history-list, continue-listening (home; its list loads only for a listener with history), use-library (status, toggling, problems)
      site-header.tsx               # the top bar, pinned (sticky, `--header-height`), in the locale layout
      header-on-scroll.tsx          # hides the top bar while the reader scrolls down, shows it on the way up (marks <html> with data-header-hidden; 2026-12-20); headerForJump sets it before the reader's jumps
      tab-bar.tsx                   # the phone's section bar (below 640px), in the locale layout
      preferences-sync.tsx          # first-paint script for saved preferences, and the store's hydration
      player/                       # player-bar (the floating bar, expanding upward in place on hover, keyboard focus or a press; since 2026-12-18 there is no full player dialog), player-controls (what it reveals; both presentational, also on /design); volume-control (mute + slider, in the bar's row from 900px); player-dock (the docked bar and its controls, loaded once something is queued; it quiets the bar 3 s into steady playback); player-host (in the locale layout); play-chooser (choosing Ayahs or a division to play, in the expanded bar)
    lib/                            # loaders (quran, credits, translations), Bismillah split, line-break segments and word groups, mushaf-lines.ts (filling Mushaf flow's lines: lengthened letters, then capped spaces; 2026-12-20), number formatting, theme, preferences (validation, first-paint script), Surah search, Al-Quran Cloud client, Ayah links and copy text; reciters.ts (types, ranges, URLs) and reciters-catalog.ts (the catalog, loaded on demand); divisions.ts (Juz', Hizb, quarter and page boundaries; the pages each Surah is on, computed at build time for the reader); reciter-library.ts (reciters grouped from the catalog, featured list; build time only), reciter-search.ts and reciter-follow.ts (search, letters, following labels; safe in the browser); sheikhs.ts (recordings grouped by Sheikh, the recording a chosen Sheikh plays in, recording names); use-catalog.ts (the catalog as a hook); mushaf.ts and mushaf-store.ts (the Mushaf's pages: types, chunk numbers, the pages this tab has loaded); focus.ts (`focusInPlace`, below); glide.ts (the page's glide to the recited Ayah, below; 2026-12-22); surah-list.ts (Surah metadata and Juz'/Hizb starts, safe in the browser; quran.ts re-exports it for pages)
      share/                        # sharing Ayahs (§6a): text.ts, layout.ts and card.ts (the card), banner.ts, audio.ts and mp3.ts (a recitation's exact part), video.ts, mp4.ts; loaded on demand
      ayah-selection.ts             # which whole Ayahs a text selection touches
      library/                      # My Library: model.ts (types, checks, backup format; no storage), db.ts (Dexie schema), actions.ts (every change, IndexedDB first; loaded on demand with Dexie)
      audio/                        # engine.ts (the audio element, Media Session, saving; loaded on demand), sync.ts (timing validation, Ayah lookup), session.ts (saved session), scope.ts (ranges and selections: what a recording can play exactly, what follows)
    stores/                         # Zustand stores (preferences.ts, player.ts, library.ts, workspace.ts: which drawer is open, the panels' actions, the 900px and 1440px queries)
    fonts/                          # self-hosted, OFL-licensed, with their license files (loaded with next/font/local)
    i18n/                           # locales, routing, request config
    messages/                       # UI strings, one file per locale, identical keys (tested)
  tests/                            # Vitest
  e2e/                              # Playwright; e2e/smoke/ runs against the real sources, only with `pnpm smoke:reciters` (playwright.smoke.config.ts)
```

**Design review page (`/design`).** `next.config.ts` exports a function of the build phase: under `next dev` only, `pageExtensions` also includes `dev.tsx`, so `design/page.dev.tsx` is a route on the development server and an ordinary non-route file to `next build`. The static export has no `/design` (an e2e test checks it returns 404). The page renders the real components with real Quran text, fetches the Saheeh International translation from Al-Quran Cloud on the server, and is marked `noindex`.

**404 page.** `src/app/global-not-found.tsx` (Next's `experimental.globalNotFound`) renders a page outside both root layouts, exported as `out/404.html` and served by Cloudflare Pages with status 404. A static file can't know the visitor's language, so it speaks Arabic and English and links to both home pages.

---

## 5. Data flow

### 5.1 Build time

1. `build-quran-json` converts the Tanzil TXT to JSON, embedding Tanzil's copyright block, and checks: 114 Surahs, 6,236 Ayahs, per-Surah counts equal to Tanzil metadata, contiguous numbering, checksums of input and output. It also writes the divisions (§3): Juz', quarters and pages in order, each Juz' on its quarter, and every quarter against the text's rub el hizb signs, with the one known difference named in the script; the text itself is not touched (its bytes are compared before and after). *Since the owner's twelfth pass (2026-12-21)* the pages come from the printed lines (`content/mushaf-lines.json`, §3), each beginning at an Ayah's first word and in order; the 25 that begin elsewhere in Tanzil's page metadata are listed as it runs.
2. `validate-content` checks every content file against its schema, cross-references (every video's speaker exists, every series' videos exist), and warns if a YouTube video stopped allowing embeds (oEmbed).
3. `next build` pre-renders every route for `ar` and `en`: 745 files, 228 of them Surah pages, 440 reciter pages and the Mushaf's 61 chunk files. A featured reciter missing from the catalog fails the build.
4. `verify-quran-export` reads every exported Surah page as a browser receives it, and every Mushaf chunk file, and compares each Ayah with Tanzil's text, character for character: Bismillah heading + space + Ayah 1 must equal Tanzil's Ayah 1, the heading must exist on every Surah but 1 and 9, and each end-of-Ayah sign must carry the right number. Any difference fails `pnpm build` (all 6,236 Ayahs in both languages pass; a one-mark change was confirmed to fail it). It also checks that each chunk page's line starts are the printed Mushaf's (§3); a printed line's break, a `<br>`, adds no text.

### 5.2 Runtime

- **Reader (one Mushaf, 2026-12-15):** `/quran/` and every `/quran/{surah}/` render the same reader, `MushafReader`, over the 604 pages. The HTML holds the pages the route opens with, in Mushaf flow (the default mode): pages 1–3 on `/quran/`, a Surah's own pages on its route (Al-Baqarah: 48 pages). The rest comes from `/data/mushaf/{n}.json`, ten pages a file, static and cached by the browser; `mushaf-store.ts` keeps what the tab has loaded.
  - *Window.* At most 16 pages are in the document (`WINDOW`). Sentinels at both ends, watched by an IntersectionObserver 1,600 px ahead, add pages as the reader nears an end and drop the far ones. A jump to a page within 4 of the window extends it; farther, the window starts again there.
  - *Place.* The browser's scroll anchoring is off on the reader's pages (`overflow-anchor: none`); the reader keeps the first Ayah below the toolbar where it was itself, after each change of the window, and when the text resizes (a translation or a font arriving above) unless the page is at its very top, where the browser would not either. *Fixed in the fifteenth pass (2026-12-21):* the place is taken on scroll in an animation frame, and the observer puts it back after a resize; when both fell in one frame (two facing pages switched on, the lines filled again for a new size), the frame could take the place already moved by the new layout before the observer put it back, and the reader lost it. The frame now takes the place only when the text and the space above it are the sizes they were when it was last kept, leaving a resize to the observer. While a jump holds its target (until the reader scrolls or presses a key, at most 10 s) only the jump moves the page: whenever the text's height differs from the height the jump was made at, it brings the target back. *Fixed 2026-12-18 (fourth pass):* the hold used to skip the observer's first report as the observation's start, but that report comes a frame later and can already carry a change; on a far jump (the Surah index's "2:255" link) the text shrank by about 5,900px in that frame and the reader was left four pages past Ayat al-Kursi. The new sheet heights made it happen at 1280px; it now compares heights instead.
  - *Pages above.* Pages before the opening page join only once the reader goes up: a scroll up that the reader did not cause itself, or a wheel, key or touch toward the top that is not meant for a panel, a drawer or a field. Added at once, they would move the toolbar under a first click and fetch a translation nobody asked for.
  - *Before hydration.* An inline script after the pages (`ReaderPlaceScript`, only in the server HTML) scrolls to the place the reader will go to: the Ayah in the hash, the Ayah read before a reload, or the route Surah's title when it begins inside a page. Hydration then finds the page in place; without it, a tap during hydration on a slow phone was lost, the page jumping between press and release. Only in Mushaf flow: another saved mode re-renders after hydration.
  - *Reload.* The reader sets `history.scrollRestoration = 'manual'` while mounted (an offset means nothing once the window differs) and saves the Ayah being read in `sessionStorage` on `pagehide`; a reload of the same address returns there.
  - *Modes and translations.* A reader who saved another mode never sees the flow flash: the head script marks `<html data-ayah-display>` before the first paint, CSS hides the flow markup until the saved mode renders, and shows it after 3 s if the app's scripts never run. The translation (default `en.sahih`) is fetched per Surah on screen, only in Ayah per line and One Ayah and only when shown; TanStack Query and the translations catalog load with it.
  - The Surah index (`/quran/surahs/`) hides its grid view and its grouping by Juz' or Hizb the same way.
- **Addresses:** each element has one id across the Mushaf: `page-N`, `surah-S`, `bismillah-S`, `ayah-S-A`. The hash may be `#page-42`, `#surah-18`, `#ayah-2-255`, or `#ayah-255`, an Ayah of the route's Surah (the form shared links use: `/{locale}/quran/{surah}/#ayah-{n}`). The reader opens at that place in every mode. Moving in the one-Ayah mode or with "Go to Ayah" updates the hash with `history.replaceState`. The Surahs panel moves to a division by setting the hash of the route already open, never leaving it.
- **Audio:** the engine module (`lib/audio/engine.ts`) owns one `HTMLAudioElement` for the visit, outside React; components read the player store and call the engine's functions. The locale layout carries only the small store and `PlayerHost`, which renders the dock once something is queued (or a saved session exists). A reader page loads the catalog and the engine right after it has loaded, so Listen starts inside the press (iOS needs that); a press that comes before the catalog has arrived is kept and plays when it does.
- **Reciters:** the library and each reciter's page are static HTML built from `reciters.json` at build time; the browser gets only what the page shows (the index's 220 names and labels, about 25 KB in its payload; a reciter page's own recordings), never the whole catalog. Play and Add to queue call the same engine as the reader. "Use in the reader" sets the saved recitation (§7).
- **Saved data:** Dexie first, Zustand mirror.
- **Downloads:** `fetch` + Cache Storage, only for CORS-OK hosts (EveryAyah, mp3quran).

---

## 6. Playback modes and Ayah synchronization

Two modes. Both highlight the current Ayah from exact data; neither estimates. As built in Phase 5 (2026-12-13); locked-screen behavior still needs real phones.

**Whole-Surah mode (mp3quran v4): default** (approved 2026-12-13)
- Why: Ayah timings that pass validation exist for 225 of the 236 Hafs recordings offered (for some of their Surahs in 137 of them), against 8 matched per-Ayah folders. One continuous file plays without gaps and does not need to start new files while the phone is locked.
- Timings are used only if they pass `validateTimings`: `complete: true`, every Ayah of the Surah exactly once, ordered starts. Otherwise they are treated as missing (below). One exception, found by the Phase 6 timing check: mp3quran sometimes publishes one Ayah as pieces that follow each other, when the reciter pauses inside it (Alafasy, As-Saffat 151: two pieces 0.3 s apart). Pieces of the same Ayah with no other Ayah between them are joined into one span, from the first piece's published start to the last one's published end, so nothing is estimated. An Ayah that comes back after another one (a reciter going back over a passage, common in prayer recordings) is still refused: "play from this Ayah", ranges and repeat would not know which time to use. Before this change the player refused both cases at runtime.
- The engine maps `currentTime` to the timing entry by binary search on `timeupdate` and every animation frame while the page is visible, allowing mp3quran's documented 50 ms of decoder variance. Ayah `0` highlights the Bismillah heading (not in Surahs 1 and 9), `-1` (isti'adha) highlights nothing, and the gap between two Ayahs keeps the last one.
- Play from this Ayah: playback starts at once inside the press, muted, and moves to the Ayah's `start_ms` when the timings arrive (iOS only allows starting audio inside a press). Previous/next Ayah seek to `start_ms`. Repeat-Ayah seeks back to `start_ms` 30 ms before `end_ms`, and at the end of the file. The overshoot while the phone is locked is still to be measured on a phone.
- **VBR files: followed from their start only.** Seeking needs the browser to turn a time into a byte position. In a constant-bitrate MP3 that is exact; in a VBR file (Xing or VBRI header) browsers use the header's 100-entry table, which is approximate. Measured in Edge (2026-12-13) by cross-correlating what the element plays after a seek with the whole file decoded by Web Audio: constant-bitrate files land within ±20 ms (the measurement's precision); two VBR files of 8–9 minutes landed 0.2–1.3 s off, growing through the file, while `currentTime` reports the requested time. So for a recording marked `vbr` the engine follows the recitation only while a file plays on from its start: Play from here, previous/next Ayah and repeat-Ayah are not offered (repeat-Ayah repeats the Surah), and any move within the file (seek bar, media keys, a saved position, switching recordings mid-Surah) sets sync to `lost`: no highlight, an honest notice and "Play from the start". Moving back to 0 restores it.
- A recording without timings for a Surah (or whose timings fail to load or validate): if the reciter has a matched EveryAyah folder, the engine plays the per-Ayah files instead; otherwise it plays without highlighting and shows the "not available" notice with a one-press switch to the same reciter's recording that can be followed, else the default (Alafasy).

**Per-Ayah mode (EveryAyah)**
- Each file is one Ayah, so the highlight is exact by construction.
- The engine plays `bismillah.mp3` before Ayah 1 of every Surah except 1 (where Ayah 1 is the Bismillah) and 9.
- Measured on desktop: 18–83 ms to switch files when the next file is buffered by a hidden preloading `Audio` element (805 ms on a cold cache without it; a `fetch()` preload did not help). The files themselves carry 14–170 ms leading and 0–600 ms trailing silence, which sounds like a natural pause. iOS Safari may ignore preloading; the phone test measures it.
- As built: used when a Surah's timings are missing or fail (above). None of the 8 matched recordings lacks timings today, so in practice it is the fallback for a failed timings request. Repeat-Ayah uses the timings in the whole file instead of switching to per-Ayah files: it works for all 225 timed recordings, not only the 8 with folders, and plays one file while the phone is locked. This replaces the Phase 1 decision (per-Ayah files for repeat); approved by the owner after Phase 5 (§15). Reciters that exist only on EveryAyah are not offered yet (Phase 6). The next file is always preloaded.

**Ranges of Ayahs and divisions** (spec §4.4; added 2026-12-13 at the owner's request). A queue item can be some Ayahs of a Surah (`from`, `to`), and a selection that spans Surahs (a page, a Juz', a Hizb, half or quarter of a Hizb, from §3's divisions) is queued as one item per Surah, sharing a `part` key. `lib/audio/scope.ts` decides what a recording can play exactly:
- a whole Surah: any recording that has it (with or without timings);
- Ayahs from Ayah 1: timings (the file plays from its start, Bismillah and isti'adha included, so VBR files qualify) or per-Ayah files;
- Ayahs from a later Ayah: the player must go straight there, so timings in a file that seeks exactly, or per-Ayah files (not VBR, not a recording without timings).

With timings, an item starts at its first Ayah (`start_ms`, silently from the press as for "Play from here") and ends 30 ms before its last Ayah's `end_ms`; a range that ends with the Surah's last Ayah plays to the file's end, like a whole Surah. The seek bar, previous/next Ayah and the progress line cover only the range. Per-Ayah mode plays only the range's files (the Bismillah only when it starts at Ayah 1). The chooser (`play-chooser.tsx`) never queues what the listener's recording can't play exactly: it names the part it can't (a Surah it doesn't have, or one where it can't start or stop at an Ayah) and plays the selection with the same reciter's other recording that can, else the default, saying so; if none can, Play is disabled. If timings that were listed fail to load for a range and there are no per-Ayah files, the item doesn't play and says why (error `range`) with the one-press switch. In a VBR file a move still loses the place (above); a range's end is then unknown too, so it plays on to the Surah's end and the notice says so; "Play from the start" restores both.

Ends: Repeat "this selection" (the `surah` repeat mode) loops the item, or all the items of its selection. "When the queue ends" is the old auto-advance: stop, or play what follows in the Mushaf with the same recording: the next division of the same kind, the rest of the Surah after some Ayahs, the next Surah after a Surah. If the recording can't play that exactly, playback stops with a notice saying so (`notice: 'cannot-continue'`). The chooser sets these when it plays: "Stop" (its default), "Repeat it" or "Play what follows".

**Repeat range and Repeat verse** (spec §4.4; the owner's tenth pass, 2026-12-20; replace "Ends" above, the repeat modes, auto-advance, `whenEnded`, `enqueueItems` and the cannot-continue notice). The player store holds `repeatRange` and `repeatVerse` (each 1–9 or `Infinity`, `REPEAT_COUNTS`) and `round` (`{ range, verse }`: which time through each, for the display), saved in the session (`lib/audio/session.ts`; `Infinity` is stored as 0; a session saved with the old `repeat`/`autoAdvance` reads as 1 and 1). The engine counts in module variables, outside React:

*Switches first (the owner's twelfth pass, 2026-12-21).* In the bar each count is behind a switch (`range-editor.tsx`), off by default: on, the count shows beside it at the last count chosen in the tab (2 at first) and is set at once; off, it is set to 1. Only the interface changed: the store, the engine and the saved session hold the counts as before, and a session saved with a count above 1 opens with its switch on.
- *Verse.* `verseAyah`/`verseRound`: the Ayah counted and which time it has started. With timings (not while silenced for a seek, not in a VBR file, `seeksApproximately`), each tick checks the counted Ayah first: when its `end_ms − 30 ms` is reached and `verseRound < repeatVerse`, it seeks back to its `start_ms` and counts on; else a new Ayah inside the item starts the count at 1. When the counted Ayah is the file's last, the `ended` event does the same. Per-Ayah files: the file is the Ayah, so `ended` replays it while `verseRound < repeatVerse`. A move (seek, Previous/Next Ayah, Go to Ayah) starts the count again at the Ayah it lands in. Where neither exact path exists (no timings, a VBR file) nothing repeats, and the range editor says each Ayah plays once (`canFindAyah`).
- *Range.* `rangeRound`: at the end of the queue's last item (`endOfItem`), the queue plays again from its first item while `rangeRound < repeatRange`, else `finish()` pauses there (`ended`), and Play (`resume`) starts the queue again from its first item. Nothing plays on after the queue by itself any more; Next Surah (`advance`, by hand or a media key) still appends what follows with the same recording when it can play it exactly.
- *A range edited while it plays.* `engine.playItems(items, { at, autoplay })` replaces the queue; `at` is the Ayah being recited. When the item holding it is the same Surah in the same recording and the Ayah is the one playing, `retarget` changes only where the item starts and ends (timings: the range and `rangeEnd` recomputed; per-Ayah: the file sequence re-filtered, the preloader re-aimed), so nothing is heard to restart; otherwise the item loads at `at`, or the range from its start, playing or paused as before. The dock (`player-dock.tsx`) subscribes to `stores/range.ts` and applies a changed range 700 ms after the last edit, unless the range is refused (an end before its start) or already what is queued. `stores/range.ts` now holds only `set`.

**Play to the end of…** (spec §4.4; 2026-12-14, the owner's request; replaced on 2026-12-18 by the range, below). `scope.scopeSelection` turns the reader's place and the saved `playScope` into a selection: to the end of the page, Juz', Hizb or half Hizb that holds the place (a division started inside, queued one item per Surah with the division's `part`, so "this selection" repeats it and "play what follows" goes on to the next one), or of its Surah. The Surah and the Quran play the whole Surah from the Ayah, as "Play from here" always did; the Quran sets "When the queue ends" to play what follows, the others to stop. `scopeRecording` applies the rules above and, when the listener's recording can't, `recitationForSelection` (the same Sheikh's other recording, else the default), named in the panel before anything plays. `engine.playScope` replaces the queue with exactly that and leaves repeat as the listener set it; when the same whole Surah is already loaded it moves to the Ayah without loading the file again.

**The range** (spec §4.4; 2026-12-18, the owner's sixth pass; replaces "Play to the end of…" above, the chooser and "Play from here"). One range, in the player, plays any stretch of the Mushaf.
- *Its ends* are typed (`scope.RangeEnd`): an Ayah (`{ kind: 'ayah', surah, ayah }`) or a numbered Surah, page, Juz', Hizb or half Hizb (`{ kind, n }`).
- *From ends to a selection.* `scope.endPlace(end, side)` turns an end into an Ayah: a division's first Ayah for From, its last for To. `rangeSelection(from, to)` turns the pair into a `{ kind: 'range', from, to }` selection (null when an end is missing or comes after the other). `endAt(kind, place)` converts an end to another kind around the same Ayah. *Since the seventh pass (2026-12-18)* both ends share one kind, the editor's Division: `rangeInKind(kind, from, to)` converts the pair, From to the division its first Ayah is in and To to the one its last Ayah is in (null when either end is out of range), and `rangeFrom(place)` gives two Ayah ends, the place to its Surah's last Ayah. (In the sixth pass each end had its own kind and `rangeFrom` ended at a Surah end.)
- *Queue items.* A range in one Surah is that Surah's Ayahs, like any other. Across Surahs, its items share a `part` with `unit: 'range'` ("Your range"); after it, "play what follows" goes on as after any Ayahs (the rest of the last Surah, else the next Surah).
- *State* (`stores/range.ts`, a small Zustand store, not saved): `set` (the listener's ends, or null), `ending` (their choice for after it, or null) and `played` (the queue array the range last played). *Since the tenth pass only `set`: the repeat counts are the player's (above).*
- *The plan.* `components/player/use-range-plan.ts` reads that store, the reader's place (`stores/workspace`), else the Ayah being recited, and the catalog. It gives the plan: the ends (`set`, else `rangeFrom(place)`: the reader's Ayah to the end of its Surah), the segments, the recording that plays it (the listener's, or `recitationForSelection` under the rules above), and what happens after it.
  - That is the listener's choice; else `'stop'` for a range they set; else the player's own repeat and "When the queue ends". While the player's queue is still the array the range played (`current`), it is the player's state, and a change sets the engine's repeat and auto-advance at once.
  - `engine.playItems(items, ending)` plays it, and `enqueueItems` queues it. *Tenth pass: `playItems(items, { at, autoplay })`; the ending, `current` and `enqueueItems` are gone (above).*
- *Where it shows.* `range-editor.tsx` shows the plan in the expanded bar. The dock (`player-dock.tsx`) mounts on reading pages before anything has played (`PlayerHost` mounts it when the workspace has a place), idle, with the range as its expansion; the toolbar's Play (`toolbar-play.tsx`) played the same plan until the owner's eleventh pass (2026-12-20) removed it, leaving the bar the one place to play.
- *What went.* `scopeSelection`, `scopeRecording`, `scopeItems`, `skippedSurahs`, `engine.playScope`, the `playScope` preference (dropped by `sanitizePreferences`), `play-chooser.tsx` and the Reciters panel's Playback were removed. The catalog loads only where needed (`useCatalog(needed)`): with a queue, or on a reading page.

**Following the recitation on the page** (spec §4.5). While the Surah on screen is playing, the page keeps the current Ayah in view (never by itself under `prefers-reduced-motion`). *Since 2026-12-18 (the owner's fourth pass)* it centers it: when the current Ayah changes, `toCenter` (in `mushaf-reader.tsx`) measures the Ayah against the reading area (from the toolbar's bottom to the floating player's top) and, unless the Ayah is wholly on screen with its middle within a calm zone of max(48px, 12% of the area) of the area's middle, calls `window.scrollBy` with `behavior: 'smooth'` by the difference. One relative scroll per Ayah, computed from where the page is at that moment, so a slide still running when the next Ayah begins is replaced by one toward the new Ayah, with no jump. An Ayah taller than 80% of the area is aligned 16px under the toolbar instead. (Until then `scrollIntoView({ block: 'nearest' })`.) Scrolling by hand (wheel, touch, scroll keys outside inputs and dialogs) or "Go to Ayah" stops the following and shows "Return to the current Ayah" at once; under reduced motion, where nothing follows, an IntersectionObserver shows it while the current Ayah is off screen. The button centers the Ayah exactly (no calm zone) and resumes following. *A glide since the owner's sixteenth pass (2026-12-22):* the browser's smooth scroll (short, the same for any distance, and restarted from rest by each new `scrollBy`) felt like a swipe, so the page now moves itself: `createGlide` (`lib/glide.ts`, no dependency) steps a critically damped spring each animation frame (`springStep`, the exact solution, so the motion is the same at any frame rate; rate 5/s: 95% of the way in about 0.9s, settled in a little over a second, never past the goal) and writes `window.scrollTo` with `behavior: 'instant'`. Its target is a function (`toCenter` of the Ayah, measured again each frame), so a page that grows or joins above, or the next Ayah beginning, turns the glide without a jolt: the speed carries over. It stops at once on a wheel, touch, pointer or key (passive listeners, only while it runs) and when the page is somewhere it didn't put it with the target no longer as far away as it was (a scrollbar dragged); where the page moved with the text (Chrome's scroll anchoring, as text above changes size: the target is as far away as before) it carries on, and the reader's place-keeping (`putBack`, when a page joins above) calls `rebase()` so its own correction isn't taken for the reader's. A frame's step is real time up to 0.1s (so a busy page doesn't slow it; longer gaps, a hidden tab, count as 0.1s). "Return to the current Ayah" glides the same way (instant under reduced motion). Unit tests check the curve (a gentle start, no overshoot, 95% by frame 56 at 60Hz, the same path at 30, 60 and 144Hz, no jump in speed on a new target) and, on a stubbed window, that it arrives and stops, carries on through scroll anchoring, and gives way to a dragged scrollbar, a wheel, a touch, a pointer and a key.

**Stepping in One Ayah during a recitation** (2026-12-18, the owner's report of the arrows fighting the audio). In One Ayah the view shows the Ayah recited, so a step by hand that only moved the reader's place was undone by the next timing update. A step now reads the player's state at the moment of the press (two quick presses never step from a stale Ayah) and calls the engine's `goToAyah(n)`: within the item playing, with exact timings in a file that seeks exactly (not VBR, §6 above) it moves to the Ayah's `start_ms` and updates the current Ayah at once, and with per-Ayah files it plays that file; playing or paused, as it was. Where that can't be done (`goToAyah` returns false and changes nothing) the reader pauses the recitation and detaches the view, which then shows the reader's place until playback starts again, the item or the display mode changes, or "Return to the current Ayah" is pressed. A recitation whose place isn't known (`sync` `none` or `lost`) doesn't lead the view, so a step there moves the view alone.

**Bismillah display rule.** In Tanzil's text, Ayah 1 of 112 Surahs begins with the Bismillah. The reader shows it as a heading by splitting off the first four words *of that Surah's own Ayah 1*, never by substituting a shared string: Surahs 95 and 97 begin with "بِّسْمِ" (with shadda), and a shared string would silently change their text. Verified: all 6,236 Ayahs appear exactly in the generated pages.

---

## 6a. Sharing Ayahs: text, picture, video (the owner's twenty-first pass, 2026-12-22)

Everything is made in the reader's browser, on demand; nothing is uploaded, no library was added, and nothing of it is in a page's first load (`next/dynamic`; `lib/share/`).

- **Text** (`text.ts`): Tanzil's Ayahs as the site holds them, between U+FD3F and U+FD3E, then the reference. The site has only Tanzil's *Uthmani* text, so a quotation is in the Mushaf's spelling; the simplified spelling many messages use ("آمَنَّا") is another text (Tanzil publishes it too), which would be a new source for the owner to approve, never something to derive from this one.
- **Picture** (`card.ts`, `layout.ts`, `banner.ts`): a canvas. The lines are filled as the reader's are, words never split from their pause marks; a test draws all 6,236 Ayahs on a card and compares what was drawn with Tanzil's text. Always DigitalKhatt New Madina (a canvas can't ask for the font features the other faces need). The banner is an SVG drawn for the card; the calligraphy inside it is the Complex's glyph, unchanged (the same test).
- **Video sound** (`audio.ts`, `mp3.ts`): only from exact sources: the chosen recording cut at its published timings, or its per-Ayah files joined. From a constant-bitrate file only the bytes of those Ayahs are requested (`Range`); the frame header gives where they are. A recording that can't be cut exactly (VBR, no timings) is replaced by one that can, and the dialog names it. Three minutes at most.
- **Video** (`video.ts`, `mp4.ts`), by what the browser has:

| Browser has | How | File | Limit |
|---|---|---|---|
| WebCodecs, H.264 and AAC encoders (Chrome and Edge on Windows, macOS and Android; Safari 26+) | encoded faster than it plays, in the background too | MP4, H.264 + AAC | none known |
| WebCodecs without an AAC encoder (Chromium on Linux) | the same | MP4, H.264 + Opus | some apps refuse Opus in an MP4; the dialog says so |
| `MediaRecorder` only | records the card as it plays, silently | MP4 or WebM | takes as long as the recitation, with the tab in front; many apps refuse WebM |
| neither | no button; the dialog says which browsers can | | |

  The MP4 is written by hand (`mp4.ts`, about 300 lines, its index checked by a test), rather than with a new dependency. *Checked here* (Chromium 158 on Linux): both ways, with a synthetic recording whose tone changes at each Ayah (H.264 and Opus, the right Ayah's sound under each Ayah, 1.0 s apart to the frame). *Not checked here:* AAC output, Safari, Firefox, real recordings (the audio hosts are blocked in this environment), and each app's upload.
- **Before launch, for the owner to confirm:** a shared picture or video leaves the site carrying (1) the Complex's calligraphy, which its terms allow in software and not in print, and (2) in a video, up to three minutes of a recitation, whose sources (mp3quran.net, EveryAyah) publish no terms for redistribution. The site offers both for personal, non-commercial sharing. The line naming tanzil.net stays on every picture and video, with or without Suhuf's mark: CC BY requires it.

---

## 7. State

- Player store (`src/stores/player.ts`, Phase 5; a vanilla Zustand store read with `usePlayer`): queue of items (each a Surah with its recording, and optionally a range of Ayahs and the selection it belongs to, §6), index, status (idle, loading, playing, paused, error), error kind, sync (`loading`, `timings`, `per-ayah`, `none`, `lost`), current Ayah, position, duration, buffered, the range's place in the file (`span`, seconds), volume, muted, speed (0.5–2×), and, since the tenth pass (§6), `repeatRange` and `repeatVerse` (1–9 or Infinity) with `round`, in place of the notice, repeat (off, Ayah, Surah or selection, queue) and "when the queue ends" (`autoAdvance`). Only the engine writes it. The session is saved to `localStorage` (`suhuf.player`, `lib/audio/session.ts`, version 1) every 5 s while playing and on pause, page hide and tab hide, and validated on read (a bad entry is dropped, never thrown; an invalid range or selection falls back to the whole Surah). A reload shows the saved Surah paused at its place; nothing downloads or plays until Play. Before Play, each queued recording is replaced by the current catalog's entry with the same code, so a refreshed catalog (a moved server, new timings) wins over the saved copy.
- Library store (`src/stores/library.ts`, Phase 7; vanilla Zustand, read with `useLibrary`): status (`idle`, `loading`, `ready`, `unavailable`), bookmarks by key, playlists (most recently changed first), history (most recent first). It mirrors the IndexedDB database `suhuf-library` (Dexie 4.4, `lib/library/db.ts`, version 1: `bookmarks` by key, `playlists` by id, `history` by "recording:Surah"), which stays the source of truth: every action (`lib/library/actions.ts`) writes the database first, then the store. Dexie and the actions load on demand (`loadLibrary`/`withLibrary`): a page that shows bookmark state opens the library after it has loaded; the home page only for a listener with a saved player session. Everything read back is checked against the Quran's real Ayah counts and the code formats (`lib/library/model.ts`); what fails is skipped, never shown. Other tabs hear of each change on a `BroadcastChannel` and read the database again. The engine notes the history as it saves its session (every 5 s while playing, on pause, page hide and the end of a Surah): Surah, recording, seconds, the Ayah for per-Ayah files, "finished"; never for a session only restored. `unavailable` (IndexedDB refused, e.g. some private modes) hides every library control. Limits (5,000 bookmarks, 200 playlists, 500 items each, 50 history entries) are enforced on each change and on import. Backup: JSON `{format: "suhuf-library", version: 1, exported, bookmarks, playlists}`, at most 5 MB; an import is all or nothing (one invalid entry refuses the file), merges (keeps what is saved; a playlist id already here is replaced only by a newer copy) and runs in one transaction.
  - *Highlights (the owner's twenty-first pass, 2026-12-22):* a fourth table, `highlights` (database version 2, added without touching the others), one row per Ayah (`S:A`, its colour, when), read into the store with the rest; the reader looks each Ayah up in it as it draws. In the backup file since its version 2 (version 1 files still load).
- `usePreferences` (`src/stores/preferences.ts`, Phase 4): Ayah display mode (per line, Mushaf flow, one Ayah), translation (an edition id, or none), Quran typeface (DigitalKhatt New Madina by default since 2026-12-18, Scheherazade New, or Amiri Quran), Quran text size (20–44 px, or the default), Surah index view (list or grid) and arrangement (in order, by Juz', by Hizb). Saved in `localStorage` (`suhuf.preferences`, Zustand's persist format, version 5); every value is validated on read (`sanitizePreferences`), so a bad or old entry falls back to the default. Version 5 (2026-12-18, the owner's sixth pass) makes DigitalKhatt New Madina the default: earlier versions saved `quranFont: 'scheherazade'` for everyone who changed any setting, so the migration drops that value from older data (the head script applies Scheherazade only from version-5 data, Amiri as before); `playScope` went with "Play to the end of…" and the `range` guide with the Reciters panel's range, and both are dropped on read. Version 4 (2026-12-18) starts the Reciters column collapsed: version 3 saved `recitersPanel: true` for everyone who changed any setting, so the migration drops that value from older data (the head script marks the column open only from version-4 data). Version 3 (2026-12-15) made Mushaf flow the default mode: version 2 saved `ayahDisplay: 'lines'` for everyone who never chose, so the migration drops that value from older data (the head script likewise applies `lines` only from version-3 data); it also adds `showTranslation` (the toolbar's switch in Ayah per line and One Ayah; true by default, hiding keeps the chosen edition) and `hints` (the guides dismissed: `mushaf`, `range`; unknown ids are dropped). Version 2 (2026-12-13) made Scheherazade New the default: version 1 saved `quranFont: 'amiri'` for everyone, so `migratePreferences` drops that value from version-1 data (a reader can't have chosen it then) and keeps everything else; the head script likewise applies Amiri only from version-2 data. The store starts with the defaults on the server and in the first render (so hydration matches the static HTML); `PreferencesSync` reads the saved values in a layout effect, before the browser paints, and mirrors face, size, mode and index layout onto `<html>`, where the head script already put them for the first paint (a unit test checks the two agree). Theme (`suhuf.theme`) and language (`suhuf.locale`) keep their own keys. Workspace (2026-12-14): `surahsPanel` and `recitersPanel`, whether each column is shown on wide screens (the Surahs by default; the Reciters only once opened, since 2026-12-18); the head script marks a collapsed Surahs column (`data-surahs-panel="closed"`) and an open Reciters column (`data-reciters-panel="open"`) on `<html>`, and the CSS shows each accordingly from the first paint. *Since the ninth pass (2026-12-20)* only `surahsPanel`: the Reciters column is gone, and a saved `recitersPanel` is dropped on read (`sanitizePreferences`; no version change, since nothing else changes meaning). `focusBlur` (the owner's thirteenth pass, 2026-12-21): Ayah per line's *Focus on the current Ayah*, off by default (a boolean; no version change, a missing or bad value reads as off). `mushafSpread` (the owner's fifteenth pass, 2026-12-21): Mushaf flow's *Two facing pages*, off by default, a boolean read the same way; the head script marks it on `<html>` (`data-mushaf-spread`) for the first paint, and the CSS lays the pages out in pairs only from 1280px and only in Mushaf flow (no `data-ayah-display`), so a narrow window or another mode needs no script. Which drawer is open on a narrow screen is not saved (`stores/workspace.ts`; *since the thirteenth pass* it also gives `EDGE_QUERY`, 900px, from where the Surahs dock and the player rail float at the window's edges, and the drawer closes; *since the fifteenth pass* `SPREAD_QUERY`, 1280px, and `useSpread()`, true when two facing pages are chosen, room for them and Mushaf flow on, which the reader uses to bring in a spread's odd partner page and the Surahs dock to float rather than dock as the column), nor the Surahs panel's list, nor the reader's place (the first Ayah that begins below the toolbar, or the one recited; the reader reports it, the panels mark it and play from it). `playScope` (2026-12-14 to 2026-12-18): where "Play to the end of…" stopped. The player's range (§6) is kept for the visit only (`stores/range.ts`), not saved. Reciter (Phase 5): `recitation`, a recording code or none (the default, Alafasy); a recording that doesn't cover the Surah falls back to the default for that page, which says so ("Recited by"). Digits and an in-app reduced-motion setting are not built yet.
- The reader passes the player store's current Ayah to `MushafView` (the Surah and Ayah being recited; 0 for a Bismillah heading) together with the reader's place (the last Ayah played or opened, else the first Ayah below the toolbar). All three display modes render from these values, so switching modes never loses the place. Each page's text comes from the server, which splits each Surah's Bismillah heading off that Surah's own Ayah 1 at build time; the reader receives it as plain data, in the HTML or in a chunk file.

---

## 8. Internationalization and RTL

- Routes: `/ar/…/` and `/en/…/` with trailing slashes. `/` is a static chooser with its own root layout: an inline script redirects to the saved choice, else the first of the browser's languages that Suhuf offers, else English; the page shows both links for crawlers and visitors without JavaScript. Verified (e2e).
- `<html lang dir>` comes from the `[locale]` layout and updates on client-side language switches without a full reload. Verified (e2e).
- Theme: `data-theme` on `<html>`, set by an inline script in `<head>` before the first paint (saved choice, else the system setting). A language switch re-mounts the root layout and React resets the attributes of `<html>`; the theme toggle restores the theme in a layout effect, before paint. The script renders only in server HTML, since a script React creates in the browser never runs. Verified (e2e).
- Adding a locale: `src/i18n/routing.ts` (locale, direction, name) plus a message file with the same keys (a test enforces this).
- Logical properties only; per-locale message files.

---

## 9. Performance budget

Measured in S6 with an almost empty app: **150 KB of gzip JavaScript** on first load (Next 16 + React 19 + next-intl). The spec's original "under 150 KB" cannot hold. Approved budget (spec §5, 2026-12-13): **first-load JavaScript ≤ 200 KB gzip** on any page, with Dexie, search, Tafsir and the full player sheet loaded on demand. Pre-rendered HTML keeps Largest Contentful Paint low regardless.

At scaffold (2026-12-13): **152 KB gzip** on `/ar/` and `/en/`, 134 KB on `/` (module scripts only; the `noModule` polyfill is not downloaded by current browsers). Unchanged after the design system and the About page (152.2 KB; 134 KB on `/` and `404.html`).

After Phase 4 (2026-12-13): **157.7 KB** on the home and About pages (the preferences store and the header's navigation are in the layout), **162.1 KB** on the Surah index, **184.7 KB** on every reader page (TanStack Query, the reader, the list of translations); 134.2 KB on `/` and `404.html`. The Tafsir dialog (1.5 KB) loads on first use. The reader leaves about 15 KB for the player (Phase 5), which should load its full sheet on demand.

After Phase 5 (2026-12-13): **187.5 KB** on reader pages, **163.8 KB** on the index, **159.3 KB** on the home and About pages (the player store and `PlayerHost` are in the layout: about 1.6–2.8 KB); 134.2 KB on `/` and `404.html`. Loaded on demand: the recitation catalog (10.6 KB) and the engine (9.4 KB), which a reader page fetches right after it loads, and the dock with the full player (11.2 KB), once something is queued.

After Phases 6 and 7 (2026-12-14): **192.6 KB** on reader pages (down from 198.5 KB once the play chooser, with the divisions table, loaded on first use instead of with the page; the bookmark toggles and the Sheikh picker's button added little, the picker itself loads when opened), **173.4 KB** on My Library, **167.0 KB** on a reciter's page, **165.2 KB** on the Surah index, **164.4 KB** on the Reciters library, **161.5 KB** on the home page (with Continue listening, whose list loads only for a listener with history), **160.6 KB** on About; 134.1 KB on `/` and `404.html`. Loaded on demand: Dexie with the library code (32.8 KB), the playlist dialog, the Sheikh picker.

After the Quran workspace (2026-12-14): **195.1 KB** on reader pages and **169.1 KB** on the Surah index (the workspace's frame and toolbar buttons; the panels' contents, the Surah list and the Sheikh list, load on demand, and only where shown), other pages unchanged.

After the Mushaf pages and "Play to the end of…" (2026-12-14): **196.2 KB** on reader pages (the page headings, the reader's place and following into the next Surah; each Surah's pages come from the server with its text, so the divisions table stays out of the page), other pages unchanged. The Surahs panel's division lists and the Playback section load with their panels.

After one Mushaf, the range picker and the guides (2026-12-15): **189.5 KB** on reader pages (`/quran/` and every Surah route), down from 196.0 KB once the translations catalog and TanStack Query load only with a translation shown and the reading settings on first open (the button starts loading them when pointed at or focused). Other pages unchanged: 161.9 KB home, 164.8 KB Reciters library, 167.5 KB a reciter's page, 173.7 KB My Library. The range picker and its hint load with the Reciters panel.

After the pinned top bar, the minimal Reciters panel and the docked columns (2026-12-18): **189.4 KB** on reader pages (the top bar's volume control is in the layout; the panel lost its monogram and lines), **169.0 KB** on the Surah index, **162.1 KB** home, **164.6 KB** Reciters library, **167.3 KB** a reciter's page, **173.5 KB** My Library, **161.2 KB** About. About 10.6 KB of headroom on reader pages.

After the second polish pass (2026-12-18: volume in the player bar, the quiet playing state, no Listen row, One Ayah's arrow keys): **188.8 KB** on reader pages (the Listen row's code went; the volume control moved from the layout into the player dock, which loads once something is queued), **168.5 KB** on the Surah index, **161.2 KB** home, **164.1 KB** Reciters library, **166.8 KB** a reciter's page, **173.0 KB** My Library, **160.3 KB** About. About 11.2 KB of headroom on reader pages.

After the toolbar's Play (2026-12-18): **189.3 KB** on reader pages (+0.5 KB, with the reader no longer pulled back to the recited Ayah from another Surah); the other pages are unchanged. About 10.7 KB of headroom on reader pages.

After the third polish pass (2026-12-18: wider columns, a one-kind Range, "Change reciter", One Ayah's steps during a recitation, the Mushaf frame and the floating player): **189.8 KB** on reader pages, **168.7 KB** on the Surah index; home, the Reciters library, a reciter's page, My Library and About unchanged (161.2, 164.1, 166.8, 173.0 and 160.3 KB). About 10.2 KB of headroom on reader pages.

After the fourth polish pass (2026-12-18: the Islamic frame, the text locked to the window's middle, centered following): **189.8 KB** on reader pages (the frame is CSS, the centering a few lines in the reader that replaced the columns' width measuring), **168.6 KB** on the Surah index, **161.2 KB** home, **164.1 KB** Reciters library, **166.8 KB** a reciter's page, **173.0 KB** My Library, **160.3 KB** About. About 10.2 KB of headroom on reader pages.

After the sixth pass (2026-12-18: DigitalKhatt New Madina by default, preloaded; the player's range in place of the chooser, "Play to the end of…" and "Play from here"): **191.6 KB** on reader pages. The toolbar's Play and the dock's host now carry the range plan, and the scope code it replaced loaded later; the range editor itself is in the dock's chunk, loaded after the page. **169.1 KB** on the Surah index, **162.2 KB** home, **165.1 KB** Reciters library, **167.8 KB** a reciter's page, **174.0 KB** My Library, **161.3 KB** About. About 8.4 KB of headroom on reader pages.

After the seventh pass (2026-12-18: one seek slider, the range in one Division, Surah names in Reem Kufi): **191.7 KB** on reader pages (+0.1 KB; the Kufi face is a 9.7 KB font file, preloaded, not script), the other pages unchanged. About 8.3 KB of headroom on reader pages.

After the eighth pass (2026-12-20: Surah names in Thuluth, and in English the Arabic name after the English one): **191.7 KB** on reader pages, unchanged; the other pages unchanged too. The Thuluth subset is a 17.4 KB font file (preloaded, not script) in place of the 9.7 KB Kufi one.

After the ninth pass (2026-12-20: the Surah titles in the Complex's calligraphy, the ornamental banner, the reciter choice in the player bar and no Reciters column): **191.0 KB** on reader pages (−0.7 KB: the Reciters column, its drawer, its button, "Focus on the text" and the `recitersPanel` preference went; the reciter picker is in the player dock's chunk, loaded after the page), **167.7 KB** on the Surah index (its picker card loads when first opened), **161.5 KB** home, **164.4 KB** Reciters library, **167.1 KB** a reciter's page, **173.5 KB** My Library, **160.6 KB** About. About 9 KB of headroom on reader pages. The titles are not script: one SVG of about 4.2 KB (gzip) per banner drawn, fetched by CSS; the banner's art is about 7 KB of CSS (1.8 KB gzip), in the site's stylesheet.

After the tenth pass (2026-12-20: Repeat range and Repeat verse in place of the queue-end choices, every Sheikh in "Change reciter", the titles' calligraphy in the Surahs panel, a quieter end-of-Ayah sign): **190.7 KB** on reader pages (−0.3 KB: the endings, "Play range", "Add to queue", the repeat button and the sync lines went), **168.3 KB** on the Surah index, **162.1 KB** home, **165.0 KB** Reciters library, **167.1 KB** a reciter's page, **174.1 KB** My Library, **161.2 KB** About (the shared chunk +0.6 KB). The panel's calligraphy is no script: the same SVGs as the banners (about 4 KB gzip each), fetched by CSS only for rows near the list's visible part (`content-visibility: auto`): 44 requests on opening Aal-i-Imraan at 1440×900, banners included, not 114.

After the eleventh pass (2026-12-20: no toolbar Play, the reciter dropdown with a Featured group, the reciter under the folded bar's title, the top bar stepping aside on scroll, Mushaf flow's filled lines, calligraphy in every Surahs-panel row): **190.6 KB** on reader pages (−0.1 KB: the toolbar's Play went and the line filling came, about even), **168.6 KB** on the Surah index, **162.4 KB** home, **165.3 KB** Reciters library, **167.3 KB** a reciter's page, **174.5 KB** My Library, **161.5 KB** About (the shared chunk +0.3 KB: the header's scroll script, in the locale layout). The reciter dropdown and its Featured group are in the player dock's chunk, loaded after the page.

After the twelfth pass (2026-12-21: the printed Mushaf's lines, Repeat range and Repeat verse as switches; the owner made the 200 KB budget a soft target for this pass, to be exceeded only for a clearly better Mushaf or player): **192.1 KB** on reader pages (+1.5 KB: page scaling and printed-line filling in `lib/mushaf-lines.ts` and its hook, the line breaks in Mushaf flow, the two switches), **168.7 KB** on the Surah index, **162.5 KB** home, **165.4 KB** Reciters library, **167.4 KB** a reciter's page, **174.5 KB** My Library, **161.6 KB** About (+0.1 KB on most: the divisions file's notes, which travel with it into the browser; the list of the 25 pages that differ from Tanzil's metadata was kept out of it for that reason). The line starts themselves are data, not script: about 2 KB of HTML a Surah page, and in the chunk files.

After the thirteenth pass (2026-12-21: One Ayah locked to the window's height, the Ayah-per-line rules and focus switch, the player rail and the Surahs handle at the window's edges from 900px): **193.6 KB** on reader pages (+1.5 KB: the rail's markup and its progress ring, the Surahs dock with its hover, focus and press rules, the focus switch and the effect that marks the active Ayah, One Ayah's measured height), **169.7 KB** on the Surah index (+1.0 KB: the dock's code is in the Quran layout, though the index shows no Surahs panel), **162.6 KB** home, **165.5 KB** Reciters library, **167.5 KB** a reciter's page, **174.6 KB** My Library (+0.1 KB each: the rail is part of the player every page carries), **161.6 KB** About. All within the 200 KB budget.

After the fourteenth pass (2026-12-21: the opening pages' frame): **193.7 KB** on reader pages (+0.1 KB: the frame's few elements on pages 1 and 2), the other pages unchanged. The frame is drawn by the stylesheet: +1.2 KB gzip of CSS on every page (13.3 KB in all; +9.0 KB raw, since the build writes each of its three SVG masks twice, with the `-webkit-` prefix for older Safari, as it does the banner's), and under 0.1 KB gzip of HTML on the pages that show it. No image is fetched.

After the fifteenth pass (2026-12-21: a frame on every page of Mushaf flow, the opening pages' medallion, two facing pages): **194.8 KB** on reader pages (+1.1 KB: the spread switch and its partner page, the frame and medallion elements, the `mushafSpread` preference, `useSpread` and the head script's line), and +0.8 to +0.9 KB on every other page (the Surah index 170.5, home 163.4, Reciters 166.3, a reciter 168.3, Library 175.5, About 162.5). The other pages gained no code of their own: the bundler re-split a shared chunk holding the preferences store and the head script (15.7 KB gzip, with a small companion file) into two files (5.0 and 11.5 KB): the extra file's own wrapper and the preference's few new lines account for the difference, measured against a build of the fourteenth pass's code. CSS: 13.9 KB gzip on every page (+0.5 KB; +3.6 KB raw, 75.7 KB): the page frame, the medallion and the spread's grid, no image. HTML: +0.05 to +0.15 KB gzip on reader pages (the frame's wrapper on each page).

After the sixteenth pass (2026-12-22: the settings-first toolbar, One Ayah fitted to its area, the glide, the scrollbars, the refined highlight): **195.4 KB** on reader pages (200,039 bytes; +571 bytes against a build of the fifteenth pass's code, 199,468: `lib/glide.ts`, One Ayah's fit and its fade veils, the switch's pointer and keyboard picks, the place kept while the settings are open), the other pages unchanged to the byte (the Surah index 170.5, home 163.4, Reciters 166.3, a reciter 168.3, Library 175.5, About 162.5). The display switch moved into the reading settings, which load on demand, so the bar itself shed its code. CSS: 14.3 KB gzip on every page (14,267 bytes, +403; 76,942 raw, +1,237): the scrollbars, One Ayah's wider area and veils, and the highlight's rules, which replace per-element classes. HTML: smaller on reader pages, by 0.6 to 0.8 KB gzip (the recited Ayah's classes became one `data-band` attribute, and the bar lost its switch): Al-Fatiha 14,607 bytes (−571), Al-Baqara 76,617 (−760), `/quran/` 17,224 (−679), Al-Imran 51,951 (−699).

After the seventeenth pass (2026-12-22: One Ayah's crossfade, the notch and its floating settings, "End of Quran", the reciters' photos and the player's background): **196.1 KB** on reader pages (200,853 bytes; +814 bytes against a build of the sixteenth pass's code, 200,039), Reciters 166.9 KB (+646 bytes), a reciter's page 169.0 KB (+629), the other pages the same to within two bytes. Each photo adds about 18 bytes gzip to the list the browser holds (`content/reciter-photos.json`). CSS: 14.6 KB gzip on every page (14,627 bytes, +360; 78,966 raw, +2,024). HTML, gzip: about 0.2 KB more on reader pages (Al-Fatiha 14,818 bytes, Al-Baqara 76,822, `/quran/` 17,444, Al-Imran 52,167), Reciters 26,146 (+699), About 22,648 (+2,793, the photo credits). New assets: 22 photo files, 346 KB in all for 11 reciters: 2 to 7 KB for each small copy (53 KB together, loaded lazily as rows come into view) and 10 to 50 KB for each large one, loaded only for a reciter's own page or the player's background.

After the eighteenth pass (2026-12-22: One Ayah's locked frame, the Wikimedia photos removed): **196.3 KB** on reader pages (201,010 bytes, +157), Reciters 166.7 KB (−235 bytes), a reciter's page 168.7 KB (−233), the other pages within 21 bytes. CSS: 14,801 bytes gzip (+174; 79,626 raw, +660). HTML, gzip: about 0.1 KB less on reader pages (Al-Fatiha 14,706 bytes, Al-Baqara 76,708, `/quran/` 17,334, Al-Imran 52,045), Reciters 25,454 (−692), About 19,858 (−2,790). Assets: the 22 photo files are gone (−345,826 bytes).

After the nineteenth pass (2026-12-22: the owner's 170 photos, One Ayah's drift back): **196.4 KB** on reader pages (201,071 bytes, +61), Reciters 169.5 KB (173,544, +2,851: the list of photos), a reciter's page 171.7 KB (175,789, +3,005), the other pages within a byte. CSS unchanged (14,801 bytes gzip). HTML, gzip: Reciters 28,664 (+3,210), the others within 4 bytes. New assets: 340 photo files, 3.86 MB (3,857,946 bytes) for 170 reciters: the 160px copies 0.81 MB together, about 5 KB each, loaded lazily as rows come near; the large ones about 18 KB each, 68 KB at most, one loaded for a reciter's page or the player's background. The originals (9.7 MB) are in the repository only.

After the twentieth pass (2026-12-22: one copy of each duplicate photo deleted, a larger photo behind the player): JavaScript unchanged on reader pages (**196.4 KB**, 201,071 bytes), Reciters 173,442 bytes (−102) and a reciter's page 175,686 (−103), for the shorter list of photos. CSS 14,913 bytes gzip (+112). HTML, gzip: Reciters 28,581 (−83), the others within 7 bytes. Photo files: 326 (−14), 3.66 MB (3,657,354 bytes, −200,592). The player loads the same large file as before.

After the twenty-first pass (2026-12-22: the selection menu and highlights, the mini-player, sharing), against a build of the twentieth pass's code: **197.2 KB** on reader pages (201,961 bytes, +890), the Surah index 174,750 (+114), home 167,453 (+131), Reciters 173,555 (+113), a reciter's page 176,002 (+316), Library 179,734 (+58), About 166,508 (+113). On demand, gzip: the selection menu 4,693 bytes, after a reader page has loaded; the share dialog 9,801, when it opens; a picture 4,140 more, a video 10,581 more, when one is chosen. The player bar's own code, which loads after the page, is 0.3 KB larger. CSS: 15,436 bytes gzip (+523; 82,405 raw, +2,281). HTML, gzip: about 1.1 KB more on every page (Al-Fatiha +1,134 bytes, Al-Baqara +1,096, `/quran/` +1,189, Al-Imran +1,119, Reciters +1,121, About +1,116): the new features' words, which every page carries for its language. No new asset file, font or dependency; the photos unchanged (326 files, 3,657,354 bytes).

---

## 10. Accessibility

Unchanged from the approved plan: semantic controls, visible focus, localized labels, polite live region, keyboard shortcuts (`Space`, `/`, `Alt+↑/↓`), axe on every route in both languages and themes.

- *The Sheikh list (2026-12-15)* is a `listbox` with one Tab stop (roving `tabindex` on its `option`s): arrows, Page Up/Down, Home/End, a letter (the next name with it; the same letter again cycles), Enter or Space to choose. Its sections are named `group`s (their visible headers are hidden from screen readers, so no name is read twice). Changes the listener makes in Playback are announced in a polite status; nothing is announced unprompted.
- *Focus inside sticky columns.* Chrome scrolls the document to a sticky element's unstuck position when something inside it is focused or scrolled into view. Focus moves in the panels and the toolbar use `focusInPlace` (`lib/focus.ts`): `focus({ preventScroll: true })`, then the panel's own scroller is moved, and the document only if the element is off screen.
- *Guides* are `role="note"` with a labelled dismiss button; after one is dismissed, focus moves to the control it describes, or to the next one.

---

## 11. PWA and offline

- Precache shell, fonts, messages; pages visited once work offline (verified with a hand-written worker).
- Downloaded audio in `suhuf-audio-v1` Cache Storage, listed with sizes. Al-Baqarah alone is 120.6 MB as an original MP3, so whole-Surah downloads show their size first and warn above 100 MB.
- Install prompt only after real use.

---

## 12. Deployment and content management

- **Host:** Cloudflare Pages free plan, `*.pages.dev`. Build: `pnpm build` → `out/`.
- **Windows build workaround:** `pnpm build` runs `next build`, then `scripts/fix-export-segments.mjs`. On Windows, Next 16.5.1 writes segment-prefetch files under a folder (`__next.$d$locale\__PAGE__.txt`) instead of the flat name the browser requests (`__next.$d$locale.__PAGE__.txt`): it builds the name from an OS path and only replaces `/`. The requests 404 (navigation still works). The script renames them; on Linux and macOS it finds nothing to change. Remove it once Next fixes the bug.
- **CI:** GitHub Actions: lint, type-check, content validation, unit tests, build, Playwright. *Not set up yet:* the same checks run locally (`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e`) before each push.
- **Repository:** Git since 2026-12-16 and GitHub since 2026-12-18 (owner), at `github.com/MazenThinks/Suhuf`; work from cloud sessions goes on a branch of its own. (Deferred by the owner on 2026-12-13 until then.) `.gitignore` excludes build output, dependencies, environment files, audio files and spike folders. No secrets exist in v1.
- **No admin dashboard in v1.** Content is JSON in Git, edited in GitHub's web editor; a broken entry fails the build. Git-based CMS (Decap or Sveltia) is a v2 option.

### Dawah content model

Every Dawah entry is approved by the owner. Scripts may *suggest*, never publish.

```jsonc
// content/dawah/speakers.json
[{
  "id": "amgad-samir",
  "name": { "ar": "أمجد سمير", "en": "Amgad Samir" },
  "bio": { "ar": null, "en": null },          // written by the owner; hidden while null
  "photo": null,
  "channels": [{ "platform": "youtube", "channelId": "UC_FFy2YxiElNMba-t-6VwTA", "handle": "@amgad_samir" }],
  "featured": true,
  "order": 1
}]

// content/dawah/categories.json
[{ "id": "lectures", "name": { "ar": "دروس ومواعظ", "en": "Lectures and reminders" } },
 { "id": "reflections", "name": { "ar": "تدبر القرآن", "en": "Quran reflections" } }]

// content/dawah/series.json
[{
  "id": "manzilat-al-tafakkur",
  "speaker": "amgad-samir",
  "category": "lectures",
  "title": { "ar": "منزلة التفكر", "en": null },
  "youtubePlaylistId": null,                  // optional link to the channel's own playlist
  "videos": ["X35X4a2E1-M", "-uTVAQc_Exg"]    // order shown on Suhuf
}]

// content/dawah/videos.json
[{
  "youtubeId": "c-ATANwS30A",
  "speaker": "amgad-samir",
  "category": "reflections",
  "series": null,
  "title": { "ar": "تدبر الفاتحة (الآيات من ١ إلى ٣)", "en": null },  // creator's title; English only if the owner writes one
  "description": { "ar": null, "en": null },
  "format": "video",                          // or "short" (vertical)
  "published": "2026-11-27",
  "relatedSurahs": [1],
  "featured": false,
  "addedAt": "2026-12-13"
}]
```

The JSON above illustrates the shape with real entries from the channel. Which videos appear on Suhuf is the owner's choice: `dawah-candidates.mjs` writes the channel's latest videos to `content/dawah/candidates/amgad-samir.json` (not rendered), and the owner copies the ones to publish into `videos.json`. Adding a Sheikh, channel, series or video is a JSON edit only.

---

## 13. Errors and observability

No telemetry in v1. Error boundaries per route; explicit loading, empty, error and offline states; source fallback with a visible note; polite update notice.

---

## 14. Risks and mitigations

| Risk | Mitigation |
|---|---|
| A free API changes or disappears | One adapter per source; bundled catalog snapshots; cached responses; mp3quran v3 as fallback. |
| Unclear audio licensing (EveryAyah, mp3quran publish no terms) | Non-commercial; attribution on About page; takedown honored. No footer contact address for now (owner, 2026-12-13); how takedown requests reach Suhuf is to be decided before launch. |
| Timing gaps or errors | Timings validated before use; honest "not available" state; automatic word timings labeled as such (if used later). |
| Seeks in VBR files are approximate (§6) | Recordings probed by `snapshot-reciters` (three files each) and marked `vbr`: followed from a file's start only, "lost" state after a move. A VBR file in a recording whose probed files were constant bitrate would still be followed after a seek: the probe is a sample, not every file. |
| iOS background playback | Whole-Surah mode (the default) avoids file switching while locked; per-Ayah mode preloads the next file; Media Session sets lock-screen title, controls and position. Not yet verified on real phones (needs the owner's iPhone and an Android phone). |
| Storage quota | Sizes shown first; warning above 100 MB; one-click clear. |
| YouTube | Embeds can be disabled by a channel at any time: the build warns, and the page falls back to "Watch on YouTube". The iframe must keep the default referrer policy (YouTube rejects embeds without a referrer, error 153). |
| Font licensing | OFL fonts only (Amiri Quran 1.003, Scheherazade New 4.500, DigitalKhatt New Madina 0.1 (portable web build), Layla Thuluth 2.0 (a renamed subset, below), IBM Plex Sans 2.0.0 and Plex Sans Arabic 1.1.0), used unmodified except Layla Thuluth ("Plex" is a Reserved Font Name), license files kept beside them in `src/fonts/`. The Amiri Quran file is byte-identical to the official 1.003 release (checked 2026-12-13). KFGQPC Uthmanic Script Hafs was considered and declined (2026-12-13): not open source, no modification allowed, and built for a different text encoding than Tanzil's (design system §3.1). DigitalKhatt New Madina (added 2026-12-13): `DigitalKhattNewMadina-VF.woff2` from DigitalKhatt's `typesetting` release `fonts-v0.1.0` (154,028 bytes, SHA-256 `55a95c5c…943b32`; built from `madinafont` revision 76fec9e), OFL 1.1 with no Reserved Font Name, copyright Amine Anane and Tarteel Inc.; license in `src/fonts/OFL-DigitalKhatt.txt`. me_quran (personal use only) and Kitab (a Naskh for another text) were considered and not used. Layla Thuluth (added 2026-12-20, the owner's eighth pass, for Surah names; it replaced the Reem Kufi subset used from 2026-12-18): Mohammed Isam's `LaylaThuluth.ttf` 2.0 (188,812 bytes, SHA-256 `31d20433…9bc74d`; fontlibrary.org is unreachable from the build machine, so it was taken from GitHub, where four unrelated projects ship the identical file), subset to the 35 letters the names use and the space; OFL 1.1 with "LaylaThuluth" as a Reserved Font Name, so the subset is renamed "Suhuf Surah Names": `src/fonts/SuhufSurahNames.woff2` (17,448 bytes), license and the list of changes in `src/fonts/OFL-SuhufSurahNames.txt`; design system §3.1. The King Fahd Complex's Surah-name calligraphy (its "Surah Name" fonts and the QCF headers), which the owner's reference resembles, was not used: the copies found forbid redistribution and modification without the Complex's permission. *Since the owner's ninth pass (2026-12-20)* the Surah titles are the King Fahd Complex's QCF V4 header glyphs, copied unchanged as SVGs (not a font file, not OFL): used under the Complex's published usage rights for its digital Mushaf (§3), which allow websites and software but keep printing to the Complex; never subset into a font, never used in print. If the owner, having read the Complex's page, finds otherwise, the titles go back to the Layla Thuluth subset (still loaded for the lists) and `public/surah-names/` is deleted. |
| Tafsir licensing | Only owner-confirmed sources (§3). |
| Reciters' photos (§3, 2026-12-22) | A wrong face, a poor photo, one that may not be published, or a reciter who objects. Only the owner's own files, named by hand; an unknown name is reported and never guessed at; low-resolution photos are used, by the owner's choice. Pictures filed under two names are listed for the owner (§3, review before launch). The repository is public, so the owner confirms each photo's rights before committing it. Removing a photo is deleting its file and a run of the script: the monogram returns. |

---

## 15. Owner decisions (2026-12-13) and open questions

**Decided at plan approval:** host on a free `pages.dev` subdomain for now; Saheeh International as the default English translation (switchable); Mishary Rashid Alafasy as the default reciter; Tafsir only from well-known verifiable sources once access and licensing are confirmed, never AI-generated; first Dawah speaker Sheikh Amgad Samir (`@amgad_samir`); repository on GitHub with no secrets or disallowed assets.

**Decided at the end of Phase 1:**
- Default playback: whole-Surah files with v4 timings; per-Ayah EveryAyah files for repeat-Ayah and memorization, and when a recording has no timings (§6). (Repeat-Ayah changed after Phase 5, below.)
- JavaScript budget ≤ 200 KB gzip (§9).
- Tafsir for v1: Al-Muyassar only.
- Dawah content in centralized data files, starting with Sheikh Amgad Samir, so speakers, series and videos can be added by editing JSON (§12).
- No contact email in the footer for now (this replaces the earlier plan for one). No custom domain yet.
- Phone tests deferred to the phases that depend on them (roadmap, Phase 1).
- Project folder moved out of OneDrive to `E:\Suhuf`.

**Decided during Phase 2:**
- English is the fallback when the browser's languages include neither Arabic nor English (§8).
- Build and preview locally first: Git (commits included), GitHub, CI and Cloudflare deployment all wait until the owner turns them on (§12). *Git and GitHub are on since 2026-12-16 and 2026-12-18; CI and Cloudflare still wait.*
- Three Ayah display modes in the reader: per line, Mushaf flow, one Ayah (spec §4.2, §7 below).

**Decided after Phase 4:**
- Scheherazade New is the default Quran face; Amiri Quran stays selectable in the reading settings and remains the wordmark's face (design system §3.1, §7 above).
- The reader keeps all 117 translations in `content/translations.json` for now.

**Decided after Phase 5:**
- Repeat-Ayah uses the timings in the whole-Surah file, as built (§6); this replaces "per-Ayah files for repeat-Ayah" from Phase 1.
- The 25 recordings with VBR files stay in the reader, followed from a file's start only, with the notice after a move (§6).
- The wordmark stays in Amiri (no image for now); revisit if the font weight needs trimming.

**Asked for after Phase 5 and built (2026-12-13):** an authentic Uthmani face (DigitalKhatt New Madina, selectable, not the default, with 0.28em of extra word spacing because its own space is 0.1em: design system §3.1), playback of Ayah ranges and of Juz', Hizb, Half Hizb, quarter and page with "when it ends" choices (§6), and a calmer Surah index with grouping by Hizb (design system §5).

**Open:**
1. The deferred phone checks: Quran text and the reader in Safari on a real iPhone (Phase 4, not possible on this machine), locked-screen playback, media controls and repeat-Ayah overshoot while locked (Phase 5), offline playback (Phase 10).
2. How visitors reach Suhuf for corrections and takedown requests, before launch (§14).
3. Whether DigitalKhatt New Madina should become the default Quran face although two marks of Tanzil's text (U+06EA in 11:41, U+06EB in 12:11) have no glyph in it and are drawn by Scheherazade New, and its words need 0.28em of extra spacing to stop touching (design system §3.1). *Checked again 2026-12-18:* its `v1.0.0` sources still define neither mark, so under the owner's zero-regression condition it stays a choice and Scheherazade New the default. **Decided 2026-12-18 (the owner's sixth pass):** after comparing KFGQPC Hafs, Uthman Taha Naskh and the QCF page fonts, DigitalKhatt New Madina is the default, with Scheherazade New drawing the two marks (no missing glyph); design system §3.1.
4. Quarter 106 (rub' of Hizb 27): Tanzil's metadata says 15:50, its text's rub el hizb sign is on 15:49; the player follows the text (§3). To confirm.
5. The featured reciters (Phase 6, `content/featured.json`): proposed as Alafasy, Abdulbasit Abdulsamad, Al-Husary, Al-Minshawi, Saad Al-Ghamdi, Maher Al-Muaiqly, Al-Sudais, Al-Shuraim (complete recordings with timings). To confirm, reorder or replace.
6. Reciters found only on EveryAyah (Phase 6): of its 79 folders, the Arabic recitations outside its Warsh and translation folders (EveryAyah does not name the riwayah; each would be checked) that are not already offered through mp3quran are Ahmed Neana, Aziz Alili, Karim Mansoori, Parhizgar, and Al-Husary's teaching (Muallim) recording. Offering them needs the player to play a recording made only of per-Ayah files (today those files only stand in for a whole-Surah recording), and a Bismillah for folders without their own `bismillah.mp3` (CLAUDE.md asks for the folder's own). Not built; for the owner to decide whether five recordings are worth it.
7. Reciter names are shown exactly as mp3quran.net writes them, in both languages, including spellings such as "Slaah Bukhatir" and "Abdulrahman Alsudaes". Correcting them would mean a reviewed list of overrides in `content/`; not done without the owner.
8. The QCF page fonts (design system §3.1, Option B), if the owner wants the printed page's exact lines: their licence page (dm.qurancomplex.gov.sa/copyright-2/) must be read first, and they would bring the Complex's glyph-coded text and word data as a new source beside Tanzil (a hidden Tanzil layer for copying, search and screen readers; highlighting from the Complex's word positions). A phase of its own, not started.
9. The Surah titles' calligraphy (owner's ninth pass, 2026-12-20; §3, design system §3.1): the King Fahd Complex's usage rights for its digital Mushaf were read in quran-ws/quran-assets' full copy, not on the Complex's own page (dm.qurancomplex.gov.sa/copyright-2/, unreachable from here). **For the owner:** read that page, and keep or replace the titles accordingly.
10. The printed lines' source (owner's twelfth pass, 2026-12-21; §3): `zonetecde/mushaf-layout` is ISC by its `package.json`, compiled from Quran.com's API; the layout is the King Fahd Complex's. Only positions are used, never text or glyphs. To confirm with the Complex's and Quran.com's terms before launch, with item 9. If it can't be used, the change is contained: `build-quran-json` would take the pages from Tanzil's metadata again and the pages' segments would carry no line starts, which leaves Mushaf flow reflowing as before the twelfth pass (a small code change, no data migration).


---

## Appendix A — Phase 1 findings (2026-12-13)

| Spike | Result | Evidence |
|---|---|---|
| S1 Text and fonts | **Pass** (Chromium, Firefox). Safari pending (phone). | Tanzil counts and numbering verified; JSON round-trip identical; both fonts cover all 33 marks used plus the end-of-Ayah sign and Arabic-Indic digits; 20 hard samples render correctly in Edge 159 and Firefox 162. |
| S2 Per-Ayah playback | **Desktop pass.** Phone pending. | URL pattern confirmed; Bismillah separate; file switch 18–83 ms. |
| S3 mp3quran.net | **Pass.** v4 chosen. | Units are ms; Surah 1/112/2 timings match file durations; Alafasy `mishary-alafasy/r1` has ayah, word, letter, phoneme timings; v4 audio URL redirects to the identical file. |
| S4 quran-align | **Pass, now optional.** | One 2016 release, 12 reciters, CC BY 4.0. |
| S5 CORS | **Pass** for both APIs, EveryAyah and mp3quran audio (including Range requests and redirects) in Edge, Firefox and WebKit. **Fail** for cdn.islamic.network (stream-only). Phone offline playback pending. | Header probes + in-browser `fetch` from another origin. |
| S6 Toolchain | **Pass with three adjustments**: `trailingSlash: true`, audio engine outside React, revised JS budget. Cloudflare Pages upload pending (needs the owner's account). | 233 pages in 15 s; player survives Surah navigation; `lang`/`dir` update on language switch; 404 for unknown Surah; offline reload of a visited page. |
| S7 Tafsir (added) | **Partial.** | Al-Muyassar available (Arabic). No verified free source for Ibn Kathir or English Tafsir without registration. |
| S8 YouTube (added) | **Pass.** | Channel `UC_FFy2YxiElNMba-t-6VwTA`; 15/15 recent videos embeddable; 3/3 played via `youtube-nocookie.com`; RSS needs build-time fetching; YouTube descriptions mostly empty. |
