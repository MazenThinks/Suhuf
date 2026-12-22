# CLAUDE.md — Suhuf permanent instructions

This file is loaded into every Claude Code session for this project. Read it before writing code or making a plan.

## What Suhuf is

Suhuf (صُحُف) is a free Islamic media platform for Quran recitations, Hadith with its explanation (since the owner's twenty-third pass) and Dawah content. Arabic (RTL) is the primary experience; English (LTR) is a complete second experience; the architecture must allow more languages later.

Suhuf stays **non-commercial** (no ads, no paid tiers). This is not only a value but a licensing requirement: several content sources allow recitations only for personal and educational use.

## Non-negotiable constraints

1. **Zero recurring cost.** No paid APIs, auth, databases, hosting, or mandatory premium libraries. Free tiers are acceptable only when their limits are documented in `docs/TECHNICAL_ARCHITECTURE.md` and a fallback exists. Never introduce a paid dependency without the owner's explicit approval.
2. **Quran text is never generated or altered.** No AI-generated, paraphrased, "corrected", or normalized Quranic text, Surah names, Ayah numbering, verse boundaries, translations, or Tafsir. Arabic text comes from Tanzil (CC BY 3.0) and is stored byte-for-byte; converting the file format is allowed, changing the text is not.
3. **No fake features.** No button that does nothing, no sync that isn't synced, no download that doesn't download, no placeholder content presented as real. If something can't be done reliably on the free stack, say so in the UI and in the docs.
4. **No ads, trackers, or third-party analytics** without the owner's approval. The only third-party embed in v1 is YouTube on Dawah pages, loaded on click.

## Content sources (canonical list — keep it in sync with the architecture doc)

| Data | Source |
|---|---|
| Arabic Uthmani text | Tanzil download, converted to JSON at build time, checksummed, **with Tanzil's copyright block embedded** (their terms require it in every derived file). Attribution + link to tanzil.net on every reading page. |
| Juz', Hizb and quarter divisions | Tanzil's metadata file (`quran-data.xml`), checked at build time against the text's own ۞ marks; written to `content/quran-divisions.json`. Where the two disagree (one place: quarter 106), the text's mark wins and the build names the exception; any other difference fails the build. Never invent a division. |
| Page divisions and printed lines | The Madinah Mushaf as printed today (the King Fahd Complex's QPC V2 layout, as Quran.com lays it out), from `zonetecde/mushaf-layout` at a pinned commit: `scripts/mushaf-layout.mjs` (run by hand; it checks the source files' SHA-256) writes `content/mushaf-lines.json`, where each line of the 604 pages begins, as positions in Tanzil's text (never text), every word placed exactly once. `build-quran-json` takes the page divisions from it (Tanzil's page metadata, an earlier printing, begins 25 pages elsewhere). Never edit a line by hand. Licence basis and caveats: architecture §3. |
| Translations, Arabic Tafsir | Al-Quran Cloud API (`api.alquran.cloud/v1`, no key, CORS OK). Credit the translator by name. Cache responses. |
| Reciter catalog, whole-Surah audio, Ayah timings | mp3quran.net **API v4** (`api.mp3quran.net/v4`, CORS OK, 600 req/min per IP). Store reciter/recitation *codes*, not ids. v3 is the fallback. Seeks in VBR files are approximate: follow those only from a file's start (architecture §6). |
| Per-Ayah audio | EveryAyah `everyayah.com/data/{folder}/{SSSAAA}.mp3` (CORS OK on audio; its catalog file has no CORS, so read it at build time). Ayah-1 files exclude the Bismillah; play the folder's `bismillah.mp3` first. |
| Hadiths: text, attribution, grading, explanation, lessons, word meanings, references, topics, in Arabic and (where it has them) English | HadeethEnc.com (**approved by the owner, 2026-12-22**): its own Excel files and public API (no key), snapshotted by hand with `scripts/hadith-snapshot.py` into `content/hadith/`, SHA-256s and version blocks kept. Its terms: republishing is allowed **without modifying, adding or deleting anything**, crediting HadeethEnc.com, showing the version number, sending it corrections and following its new versions; no inappropriate ads. `pnpm build` ends with `verify-hadith-export`, which compares every text published with the snapshot, character for character. Never edit a text in `content/hadith/`; a mistake goes to HadeethEnc. |
| Hadith numbers | HadeethEnc's own references. A number is linked to sunnah.com only where `scripts/hadith-numbers.py` (by hand) found the Hadith's own words under it in `fawazahmed0/hadith-api` (Unlicense, a pinned commit; compared only, none of its text is kept or shown): `content/hadith/confirmed-numbers.json`. **Approved by the owner, 2026-12-22, strictly as this verification-only lookup for the sunnah.com links:** never show its text, gradings or anything else of it on the site, and never fetch it from a page or the build. |
| Dorar.net, sunnah.com | **Links only**, for readers to verify a chain or a ruling. Never read, copy, cache or proxy them: both turn automated requests away, Dorar's API needs a key and its terms, as far as they could be read, forbid passing its data on, and sunnah.com's API needs a key (architecture §3, Hadith). No link to them has been opened from the development environment: the owner checks them by hand before launch (roadmap, Phase 11). |
| Dawah videos | YouTube IFrame Player API on `youtube-nocookie.com`, click-to-play; channel RSS read at build time (no CORS); owner-approved JSON only. |
| Surah title calligraphy | The King Fahd Complex's Surah-header font of its digital Madinah Mushaf (`QCF4_QBSML.ttf`, QCF V4), each of the 114 glyphs copied unchanged into `public/surah-names/NNN.svg` by `scripts/surah-calligraphy.py` (run by hand; it checks the font's SHA-256) and checksummed in `content/surah-calligraphy.sha256`. Never redraw, retouch or reorder a title; never use it for printing. Licence basis and caveats: architecture §3. |
| Reciters' photos | The owner's own files (163 of the 220 reciters since 2026-12-22), put by hand in `assets/reciter-photos/`, named by the reciter's code or exact English name (its README lists all 220; the originals are committed, never served). `scripts/reciter-photos.py` (run by hand, no network) crops them (centred, or as `crops.json` there says) and resizes them into `public/reciter-photos/` (WebP, never enlarged) and `content/reciter-photos.json`. Every readable photo is used, low-resolution ones too (the owner's nineteenth pass): only a file that can't be read, has no reciter's name or is a second photo of one reciter is left out, and named. Two reciters never share a picture: seven pairs did, and one copy of each was deleted by a rule the owner should confirm (architecture §3); never settle whose photo it is from a face. Never fetch a photo from the web; never import one the owner hasn't put there. A reciter without a photo keeps the monogram. Behind the player the photo is strong enough to need stronger colours over it (`.player-photo` in `globals.css`): change its opacity and those together, and the e2e contrast test decides. Rights, credits and the review list before launch: architecture §3. |

`cdn.islamic.network` sends no CORS headers: stream-only, not used in v1. Verified details for every source are in the architecture doc's §3 and appendix A.

If a source changes terms, goes down, or would need replacing, stop and raise it before switching.

## Tech stack (frozen until the owner agrees otherwise)

- Node.js 26 LTS; pnpm (installed with npm, since Corepack no longer ships with Node).
- Next.js 16.5 App Router with `output: 'export'` and `trailingSlash: true` (static site, no server).
- React 19.3 + TypeScript 7 (`strict`).
- Tailwind CSS v4 with CSS variables for themes; RTL through `dir` and logical properties (`ms-`, `pe-`, `start-`), never a mechanical mirror.
- shadcn/ui components copied into the repo.
- Zustand (client state), TanStack Query (network cache), Dexie (IndexedDB).
- Native `HTMLAudioElement` + Media Session API for audio (no audio library). The element lives in a module-level engine **outside the React tree**: a language switch re-mounts the `[locale]` layout and would stop any `<audio>` React renders.
- `next-intl` for i18n.
- Zod for content validation **at build/test time only** — it must not ship to the browser.
- Cloudflare Pages for hosting.
- Biome for lint and format (ESLint's TypeScript tooling doesn't support TypeScript 7).

Rationale and rejected alternatives: `docs/TECHNICAL_ARCHITECTURE.md`. Docs for the installed Next.js version ship in `node_modules/next/dist/docs/`: check them rather than relying on memory, since Next 16 changed many APIs.

## Working rules

- **Approval gates.** Architecture changes, new external sources, new dependencies, and destructive operations need the owner's approval first. Update the relevant doc in the same change.
- **Content lives in data, not components.** Reciters, Sheikhs, videos, featured lists, the list of reciters' photos, Hadiths, and Surah metadata live in typed JSON under `content/`. A grep for a reciter name, Sheikh name, or YouTube ID inside `src/components/` must return nothing.
- **Ayah sync is honest.** Highlight only from exact sources: per-Ayah files (the file *is* the Ayah) or published timing data. Never estimate timings. If no data exists, show the "not available" state described in the spec.
- **Bismillah.** Show it as a heading by splitting the first four words off *that Surah's own* Ayah 1 text. Never substitute a shared Bismillah string: Surahs 95 and 97 begin with "بِّسْمِ" (with shadda).
- **Hadith is quoted, never written.** Nothing about a Hadith is generated, translated, summarized, corrected or graded here. Where HadeethEnc has no English, the English pages say so and show the Arabic. The source's grading is always shown in its own words; the filter calls one sahih or hasan only where that is all the source says of the whole Hadith, and "other or detailed" otherwise. A narrator is named only as the text's opening names them (`lib/hadith/parse.ts`; the companions' several names are joined by hand in `content/hadith/narrators.json`, still to be read by someone who knows the narrators: roadmap, Phase 11). Quran quoted inside these texts stays as the source has it and is set in the Naskh reading face, never the UI face. One reader page serves every Hadith (`/hadith/read/?id=`): a page each would pass the free hosting's 20,000 files.
- **Dawah curation.** Scripts may write suggestions to `content/dawah/candidates/`; only the owner moves entries into the published files. Never machine-write descriptions or English titles.
- **Typography.** Quran text is always set in the Quran face (`DigitalKhatt New Madina` by default, with `Scheherazade New` drawing the two marks it lacks, U+06EA and U+06EB; `Scheherazade New` and `Amiri Quran` are the reader's alternatives, and Amiri Quran is the wordmark's face). The Surah title where each Surah begins is the King Fahd Complex's Thuluth calligraphy (the SVGs above, drawn as a CSS mask in the text colour, inside the ornamental banner); in English the English name comes first ("Surah Al-Mulk – " and the calligraphy), and the calligraphy is hidden from screen readers. The Surahs panel's Surah rows show the same calligraphy, compact (in English after the English name; the row named in text for screen readers). The panel's Juz', Hizb and Pages rows show it too, at the same height, so the panel has one scheme. Surah names in other lists (the index, history, a reciter's Surahs) are set in Thuluth, `Suhuf Surah Names` (a renamed subset of the OFL `Layla Thuluth` with only the letters the 114 names use: a name with a new letter needs the subset rebuilt, under a name other than the Reserved "LaylaThuluth"); in English the Arabic name follows the English one, hidden from screen readers. UI text uses `IBM Plex Sans Arabic` / `IBM Plex Sans`. Never set Quran text in the UI face. Mushaf flow sets the printed Mushaf's own lines where one fits (DigitalKhatt only; phones, large sizes and the other faces reflow) and fills its lines with DigitalKhatt's own lengthened letters (`jalt`, a font feature), each page's text scaled a little, and capped spaces: never by inserting tatweel or any other character. One Ayah may set a long Ayah smaller so it fits whole (never under 20px, its translation never under 14px); size only, never the text. The recited Ayah's highlight never covers a mark: in Mushaf flow it is a stroke shorter than the line, painted beneath the text (an e2e test compares pixels).
- **Player persistence.** The player lives in the locale root layout and must never unmount on navigation.
- **A quiet reading toolbar.** At rest it holds only "Reading settings" and the switches of the mode shown (the owner's sixteenth pass); the display mode and every other reading option live in the settings panel. Put new reading options there, not on the bar. Since the seventeenth pass it is a floating notch (icons only, centred, as wide as its buttons, nothing across the page), and the settings are a card that floats over the text, never pushing it (closed by a press outside, Escape, or Tab leaving it). One Ayah's frame is locked to the window (the eighteenth pass): the header, the notch, the position line, the Ayah's actions and the step buttons keep their exact place by step, key, recitation or scroll, and the credits and footer rise over them (`data-focus-locked`; an e2e test reads every frame). Only the Ayah changes, with a short crossfade and a few pixels' drift in the direction of travel (a transform inside its own area, so nothing in the layout shifts; none under reduced motion).
- **The mini-player.** Once a recitation is loaded, the folded controls bar is a compact player (the owner's twenty-first pass): the reciter's small photo or monogram, their name, the Surah, the range, one position slider, play/pause, next Surah and the volume, used in place; hover, focus or a press opens the full controls beside or above it (never over its sliders). Its size never changes by itself and it never covers the text on wide screens (`useCardRoom`). Only one position slider and one volume are ever shown. The photo behind the controls shows only while they are open.
- **Highlights.** Selecting text opens a small menu for whole Ayahs (four colours, remove, Play this Ayah, share). A highlight is a wrapper with a colour (`data-mark`), painted beneath the text and shorter than the line like the recited stroke; it never adds, removes or changes a character, and is named for screen readers. Kept in IndexedDB with My Library and in its backup (version 2; keep reading version 1).
- **Sharing.** Text, picture and video are made in the browser, on demand, with nothing uploaded and no library (`lib/share/`; architecture §6a). Quran text in them is Tanzil's, byte for byte, and Uthmani only: the owner decided against adding Tanzil's simplified text for now (twenty-second pass), so never offer, derive or fetch another spelling. The line naming tanzil.net stays on every picture and video, whatever the branding switch says (CC BY). A video's sound is cut only from exact timings or per-Ayah files, three minutes at most, and the dialog says beforehand what the browser can't do (AAC, MP4, or video at all).
- **Phones.** Every page and state works from 320px wide and on a phone held sideways, in both languages (the owner's twenty-second pass; design system §4, `e2e/phone.spec.ts`). A small control takes `.touch-area` (44px tall to a finger, the drawing unchanged); a field's text is 16px or more on touch screens (iOS zooms into smaller); nothing scrolls the page sideways; a name wraps rather than being cut where there is room for a second line. What floats (Ayah menu, settings, dialogs) stays inside the window and clear of the player's pill; on touch the Ayah menu stands below the selection, the system's own being above. Chromium's phone emulation is not an iPhone: say what still needs a real one (roadmap, Phase 11).
- **Accessibility.** Real buttons and links, visible focus, labels in the active language, WCAG 2.2 AA contrast, `prefers-reduced-motion` respected (under it the page never scrolls to follow a recitation by itself; otherwise it glides, `lib/glide.ts`).
- **Verification.** Vitest for logic, Playwright for the golden journeys in the spec. Run them, and check the feature in a browser, before calling it done. If something can't be tested here, say so.
- **Progress.** Update `docs/DEVELOPMENT_ROADMAP.md` (status table + progress log) when a phase or significant task completes.

## Don't

- Don't bypass YouTube terms (no downloading or scraping videos).
- Don't strip or replace diacritics, or "modernize" the Arabic text.
- Don't add a backend. If one seems necessary, raise it first.
- Don't add emoji to the UI or code unless the owner asks.
- Don't commit secrets or `.env` files.

## Docs

- `docs/PROJECT_SPECIFICATION.md`: what we're building and why.
- `docs/TECHNICAL_ARCHITECTURE.md`: stack, sources, data flow, risks.
- `docs/DESIGN_SYSTEM.md`: visual identity, tokens, components, RTL rules.
- `docs/DEVELOPMENT_ROADMAP.md`: phases, status, progress log, open questions.

If code and docs disagree, fix one of them in the same change.
