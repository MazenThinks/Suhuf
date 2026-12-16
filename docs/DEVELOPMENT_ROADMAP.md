# Suhuf — Development Roadmap

**Last updated:** 2026-12-14
**Current phase:** 7 — My Library: built 2026-12-14, exit checks pass. Phase 6 (Reciters library) is done, with every recording offered playing in the real-audio smoke check. Reading and listening now share one Quran workspace (Surahs, the text, Reciters; owner, 2026-12-14), where reciters are chosen Sheikh first, then recording, the text is laid out in numbered Mushaf pages, and the Reciters panel chooses how far to play (2026-12-14). Phases 4 and 5 are built, with their real-phone checks outstanding. Phase 3 (foundation) is partly done alongside. Work is local only for now: building and previewing on localhost, with Git, GitHub, CI and deployment all set aside, commits included (owner, 2026-12-13).

---

## 1. Status

| # | Phase | Workflow stage | Status |
|---|---|---|---|
| 0 | Discovery and documentation | A, B | Done, approved 2026-12-13 |
| 1 | Technical spikes | B | Done 2026-12-13; phone tests deferred to Phases 4 and 5 |
| 2 | Design system | C | Built; reviewed by the owner on `/design` (2026-12-13) |
| 3 | Foundation | D | In progress: scaffold, routing, theme, lint/format, Quran text pipeline, About and 404, preferences store done; GitHub, CI and staging deferred by the owner |
| 4 | Quran index and reader | D, E | Built 2026-12-13; exit met except Safari on a real iPhone (needs the owner's phone) |
| 5 | Audio player and Ayah sync | D, E | Built 2026-12-13; exit met except the locked-screen tests on a real iPhone and Android phone |
| 6 | Reciters library | D, E | Done 2026-12-14 (exit check below) |
| 7 | My Library (bookmarks, playlists, history) | D, E | Built 2026-12-14; exit met |
| 8 | Dawah video library | D, E | Not started |
| 9 | Search | D, E | Not started |
| 10 | PWA, offline, downloads | D, E | Not started |
| 11 | Hardening and launch | E, F | Not started |

Each implementation phase ends with its own testing. A phase is not done until its exit criteria pass in a real browser.

---

## 2. Phases

### Phase 0 — Discovery and documentation (done)

Approved by the owner on 2026-12-13, with the decisions recorded in architecture §15.

### Phase 1 — Technical spikes

Full evidence: architecture appendix A. Spike code lives in the scratch area and in `spikes/` (git-ignored); none of it is merged.

| Spike | Result |
|---|---|
| S1 Quran text and fonts | **Pass** in Chromium and Firefox. Safari: phone test. |
| S2 Per-Ayah playback | **Pass on desktop** (18–83 ms between files). Locked-screen and background behavior: phone test. |
| S3 mp3quran.net | **Pass.** API v4 chosen; timings in ms and accurate to file length; 270 of 300 recitations timed. |
| S4 quran-align | **Pass**, now optional (v4 provides timings). |
| S5 CORS and downloads | **Pass** for both APIs and the EveryAyah and mp3quran audio hosts, in Edge, Firefox and WebKit. **Fail** for cdn.islamic.network (stream-only). Offline playback on phones: phone test. |
| S6 Toolchain | **Pass with adjustments** (below). Cloudflare Pages upload: needs the owner's account. |
| S7 Tafsir (added) | **Partial:** Al-Muyassar (Arabic) available; no verified free source for Ibn Kathir or English Tafsir. |
| S8 YouTube (added) | **Pass:** Sheikh Amgad Samir's channel found; recent videos embeddable and playing via `youtube-nocookie.com`. |

**Phone test (owner): deferred.** On 2026-12-13 the owner chose to move on without it. What it would have checked is still checked before the phases that depend on it: Quran text in Safari at Phase 4's exit, locked-screen playback and file switching at Phase 5's exit (real iPhone and Android), offline playback at Phase 10's exit. The page remains available for an earlier check. `spikes/phone-test/` is a self-contained page that tests both playback modes on Surah Al-Mulk, auto-advance into Al-Ikhlas, repeat-Ayah, lock-screen controls, offline saving, and font rendering, then collects the results for pasting back. It must be served over HTTPS:
1. Create a free Cloudflare account (no card needed; it will host Suhuf anyway).
2. In the dashboard, create a Pages project by uploading the `spikes/phone-test` folder (direct upload). It gets a `*.pages.dev` address.
3. Open that address on an iPhone (Safari) and an Android phone (Chrome), follow the steps on the page, and paste the copied results back.

**Adjustments adopted from Phase 1** (already reflected in the docs):
1. `trailingSlash: true` in the Next config (unambiguous static paths on every host).
2. The audio engine lives outside the React tree (a language switch would otherwise stop playback).
3. mp3quran.net API v4, storing permanent codes.
4. Bismillah: split from each Surah's own Ayah-1 text (95 and 97 differ); per-Ayah playback plays `bismillah.mp3` first; v4 timing entry 0 highlights the heading.
5. Tanzil's copyright block is embedded in every derived data file.
6. Catalog and YouTube feed reads happen at build time (no CORS).

**Decided by the owner (2026-12-13):**
- Default playback: whole-Surah files with mp3quran.net v4 timings; per-Ayah EveryAyah files, preloaded, for repeat-Ayah and memorization, and when a recording has no timings (spec §4.5).
- JavaScript budget: ≤ 200 KB gzip first load (spec §5).
- Tafsir for v1: Al-Muyassar only; Ibn Kathir and English Tafsir later (spec §4.2).
- Project folder moved out of OneDrive to `E:\Suhuf`.

**Exit:** closed by the owner on 2026-12-13 with the four items above decided and the phone tests deferred (above).

### Phase 2 — Design system

The design system lives in the application's code, so the Phase 3 scaffold was built first (below).

- **Done:** tokens in `src/app/globals.css` as Tailwind v4 theme variables (Tailwind's default palette, sizes and weights removed, so only Suhuf's tokens exist); self-hosted fonts; automated contrast check of every token pair in both themes (`tests/design-tokens.test.ts`, all pass).
- **Done:** primitives (`Button`, `IconButton`, `Notice`, `SkeletonLines`); static player (collapsed bar and full player, with and without verse timings); Ayah block with the current-Ayah band, Bismillah heading, Ayah actions and Quran credits; Surah row.
- **Done:** development-only `/design` page (`src/app/[locale]/design/page.dev.tsx`, at `localhost:3000/ar/design/` and `/en/design/`): colors, type, buttons, Surah rows, Al-Fatiha and Al-Ikhlas from the Tanzil text with the Saheeh International translation fetched live, both player states, a docked player bar, and the four data states. It is not in the static export (architecture §4). Axe-clean in all four language and theme combinations.
- **Done (owner request, 2026-12-13):** three Ayah display modes (Ayah per line, Mushaf flow, one Ayah) with the same highlight in each, a one-Ayah fallback when nothing plays, and a mode switch; previewed live on `/design` with a stand-in for the player (no audio until Phase 5). Spec §4.2, design system §5.
- **Moved to their phases:** reciter tile (Phase 6) and video tile (Phase 8), which need their real data to design honestly; the "more" menu for Ayah actions on touch screens (decided in Phase 4: not needed while three actions fit; revisited when play and bookmark make five).
- **Exit:** automated contrast report passes (done); owner approves `/design` in all four combinations. The reader and full-page player screenshots follow at Phases 4 and 5.

### Phase 3 — Foundation

- **Owner prerequisites:** ~~project folder outside OneDrive~~ (done: `E:\Suhuf`); ~~Node.js 26 LTS and Git~~ (done: Node 26.15, Git 2.56, pnpm 12.29). A GitHub repository and a Cloudflare account are needed later: the owner deferred GitHub, CI and deployment on 2026-12-13 to build and test locally first. No contact email in the footer for now (owner, 2026-12-13).
- **Done:** scaffold with the versions in architecture §2; strict TypeScript, Vitest, Playwright (installed Edge), axe. Locale routing with the `/` chooser (English fallback approved), `lang`/`dir`, theme and language switches (client-side, theme kept). App shell (header, footer with an About link, skip link).
- **Done:** lint and format with Biome (architecture §2: ESLint can't run with TypeScript 7).
- **Done:** Quran text pipeline: Tanzil's Uthmani text and metadata stored byte-for-byte in `content/raw/`, `pnpm content:quran` builds `content/quran-uthmani.json` (copyright block embedded) and `content/surahs.json`, typed loaders in `src/lib/quran.ts`, Bismillah split, and tests (checksum, 114 Surahs, 6,236 Ayahs, byte-for-byte round trip).
- **Done:** About and sources page (`/ar/about/`, `/en/about/`, credits in `content/credits.json`); bilingual 404 page exported as `404.html`.
- **Done (with Phase 4):** preferences store (`src/stores/preferences.ts`, architecture §7).
- **Next:** `snapshot-reciters` and `validate-content` scripts.
- **Deferred by the owner (local first):** GitHub repository, CI on GitHub Actions, Cloudflare Pages staging deploy.
- `docs/CONTENT_GUIDE.md` for the owner (adding speakers, videos, series, reciters, featured items).
- **Exit:** language and theme switching work on every route; no dead links; tests green locally. Staging URL and CI join the exit once the owner turns GitHub and Cloudflare back on.

### Phase 4 — Quran index and reader

- 114-Surah index with search, Makki/Madani filter, list/grid, Juz' grouping.
- Reader: Arabic text, Bismillah heading, translation (Saheeh International default) with translator credit and switcher, font and size settings, previous/next Surah, deep links.
- The three display modes from Phase 2 (`AyahView`), with the chosen mode remembered in the preferences store.
- Ayah actions: copy with reference, share link. Bookmark arrives in Phase 7 (button hidden until then).
- **Exit:** all 6,236 Ayahs verified against the checksummed source in the built pages; deep link to 2:255 lands on Ayat al-Kursi; Playwright journey "open Surah, switch translation, copy an Ayah" passes in both languages; Quran text checked in Safari on a real iPhone (deferred from spike S1).
- **Done (2026-12-13):** `/quran/` index (search by name, number, meaning or `2:255` reference; Makki/Madani filter; list or grid; Juz' grouping with links to each Juz' start); 228 reader pages (`/{ar,en}/quran/1…114/`) with the Bismillah heading, the three display modes, translation switcher over 117 Al-Quran Cloud translations (Saheeh International by default) or none, Quran typeface (Scheherazade New by default since the owner's review, or Amiri Quran) and size, "Go to Ayah", previous/next Surah, deep links (`#ayah-n`); Ayah actions copy, share link and Tafsir al-Muyassar (a dialog, loaded on first use). Mode, translation, typeface, size, index view and grouping are saved on the device and applied before the first paint. The About page lists every translation offered. Header link to the Quran; "Read the Quran" on the home page.
- **Exit status:** (1) `pnpm build` now verifies all 6,236 Ayahs in both languages' exported pages and fails on any difference (shown to catch a single changed mark). (2) `/ar/quran/2/#ayah-255` lands on Ayat al-Kursi in all three modes, and stays there while the translation loads (Playwright, phone size). (3) The journey passes in Arabic and English (Playwright, with Al-Quran Cloud mocked by marked test text; the copied text is compared with Tanzil's byte for byte). (4) **Not done:** Safari on a real iPhone; it can't be run on this Windows machine. Until then Safari is untested for the reader.

### Phase 5 — Audio player and Ayah sync

- Audio engine module (single element, Media Session, persistence), player store, collapsed bar and full player.
- Whole-Surah mode with v4 timings; per-Ayah mode with Bismillah; repeat, auto-advance, queue, speed.
- Honest "not available" state; auto-scroll with "Return to current Ayah".
- **Exit:** spec journey 1 passes; repeat-Ayah and auto-advance verified; tested on a real iPhone and Android phone with the screen locked.
- **Done (2026-12-13):**
  - **Recordings.** `content/reciters.json`, a reviewed snapshot (`pnpm content:reciters`): 236 recordings in Hafs an Asim by 220 reciters, 228 with Ayah timings, 8 matched to EveryAyah folders, 25 marked VBR. Reciter choice in the reading settings, remembered.
  - **Engine.** One audio element outside React, with Media Session and the saved session: shown paused after a reload, refreshed from the catalog before Play.
  - **Player.** The docked bar on every page, and the full player as a bottom sheet on phones or a side panel on desktop. It has seek, previous/next Ayah and Surah, speed, repeat (off, Ayah, Surah, queue), volume, auto-advance, the queue (reorder, remove) and the sync status.
  - **Reader.** A listen row with "Add to queue" and "Recited by", "Play from here", and the page following the recitation with "Return to the current Ayah". There is an honest notice for recordings that can't be followed, with a one-press switch.
  - **Per-Ayah fallback.** Used when a Surah's timings fail, Bismillah file first.
- **Exit status:**
  1. Spec journey 1 passes in Arabic and English (Playwright, with audio and timings mocked; the same journey checked with real mp3quran audio in Edge).
  2. Repeat-Ayah and auto-advance pass in Playwright, with no timing races: the test records every highlight change, and reaches the end of a Surah through the seek bar.
  3. **Not done:** locked-screen playback, lock-screen controls and file switching on a real iPhone and Android phone. They can't run on this machine.

### Phase 6 — Reciters library

- `reciters.json` from mp3quran v4 (245 reciters) with optional EveryAyah folders; refresh script reviewed before commit.
- Index, search, reciter pages, featured reciters (Alafasy first), sync-availability label.
- **Exit:** every listed recitation plays Al-Fatiha in an automated smoke check.
- **Done (2026-12-13/14):**
  - **Library.** `/reciters/`: 220 reciters (every mp3quran reciter with a recording in Hafs an Asim), the featured row from `content/featured.json` (a proposal: architecture §15), search by name in Arabic or Latin letters, sections by first letter. Rows name the person only, with how many recordings and Surahs (owner, 2026-12-14).
  - **Reciter pages** (440, both languages): the recording switch, coverage and how it is followed, Play all, Use in the reader, every Surah with play, queue and Add to a playlist, and the Favorite button (Phase 7).
  - **Sheikh first, then recording** (owner, 2026-12-14): the reader's flat select of 236 recordings ("Name · Murattal (followed from the start only)") is replaced by the Sheikh picker (search, featured, by letter; names only) and, for a Sheikh with several recordings of the Surah, a Recording choice with one line on how it is followed. Sentences name a recording by its Sheikh, adding the style only to tell two of the same Sheikh apart.
  - **Phone section bar** (below 640px): Home · Quran · Reciters · My Library; the player docks above it.
  - **Timings checked one by one.** The first smoke run found Surahs whose published timings are incomplete (for example Abdulmohsen Al-Askar, Al-Fatiha: Ayah 1 missing): the player rightly refused them, but the catalog listed them as timed. `scripts/reciter-timings.mjs` now fetches and validates every timed Surah of every recording, in the snapshot script and on its own (`pnpm content:reciters-timings`). Its first run dropped 3,541 Surahs, most of them only because mp3quran publishes some Ayahs in consecutive pieces (Alafasy, As-Saffat 151); `validateTimings` now joins such pieces from the first piece's start to the last one's end (architecture §6), and 2,585 Surahs came back. Still refused: 868 where an Ayah comes back after another (a reciter going back over a passage) and 88 marked incomplete.
- **Exit status:** see the progress log (2026-12-14): the smoke check plays every recording offered, through the app, with real audio.

### Phase 7 — My Library

- Dexie schema; bookmarks, playlists, history, continue listening; export/import.
- **Exit:** spec journeys 3 and 4 pass; data survives restart; malformed imports rejected clearly.
- **Done (2026-12-14):** `/library/` with Continue listening, playlists, bookmarks (Ayahs, Surahs, favorite reciters, recitations) and the backup; bookmark toggles on Ayahs, the reader's listen row, reciter pages and the full player; Add to a playlist from reciter pages and Save the queue as a playlist; Continue listening on the home page. Dexie 4.4.7 (part of the approved stack), loaded on demand only (32.8 KB gzip with the library code); IndexedDB first, the store second; other tabs kept in step; limits enforced; every library control hidden where IndexedDB is refused (spec §4.6, architecture §7).
- **Exit status:**
  1. Journey 3 passes: an Ayah bookmarked, the tab closed, a new tab opened: still bookmarked; listed in My Library with a link to the Ayah; removed there, unpressed in the reader.
  2. Journey 4 passes: three Surahs from two reciters added from their pages to a new playlist, reordered, played: each Surah follows the last with its own reciter (audio mocked).
  3. Data survives a restart: a new browser context made from the saved storage (IndexedDB included) shows the playlist, the Surah bookmark and the favorite reciter.
  4. Malformed imports are refused whole with a sentence each (not JSON, not a backup, an invented Ayah), and change nothing; a real backup round-trips.

### Phase 8 — Dawah video library

- Content model from architecture §12; seed speaker Sheikh Amgad Samir; `dawah-candidates` script; owner selects the first videos and series.
- Speaker, video and series pages; categories; related videos; featured row; click-to-play embed with "Watch on YouTube" fallback.
- **Exit:** spec journey 6 passes; no Google request before the user clicks play (network panel check).

### Phase 9 — Search

- Lazy client-side index: Surah names, Arabic text (diacritic-insensitive), cached translation, reciters, speakers, videos.
- **Exit:** "الرحمن", "Rahman", "mercy" and a reciter's name return sensible results in both languages.

### Phase 10 — PWA, offline, downloads

- Serwist (Turbopack plugin) or the hand-written worker; manifest; update notice.
- Save-for-offline for EveryAyah and mp3quran audio only; sizes shown; warning above 100 MB.
- **Exit:** spec journey 5 passes on a real phone in airplane mode.

### Phase 11 — Hardening and launch

- Accessibility audit (axe + VoiceOver and TalkBack in both languages), performance against the budget, SEO (titles, descriptions, Open Graph, sitemap, canonical, `hreflang`), cross-browser and device pass, full RTL review by an Arabic reader.
- README, deployment guide, content guide review.
- **Exit:** all success criteria in spec §9; the owner has decided how visitors reach Suhuf for corrections and takedown requests (no footer email for now, see spec §4.10); owner sign-off; production deploy.

---

## 3. Definition of done (every feature)

- Works in Arabic and English, light and dark, mobile and desktop.
- Loading, empty, error and offline states exist.
- Keyboard and screen-reader usable; axe reports no violations.
- No console errors or warnings.
- Unit tests for logic; Playwright for the journey it belongs to.
- Docs updated if behavior, sources or architecture changed.

---

## 4. Decisions

| Decision | Status | Doc |
|---|---|---|
| Stack (Next.js 16.5 static export, React 19.3, TypeScript 7, Tailwind v4, shadcn/ui, Zustand, TanStack Query, Dexie, next-intl, native audio) | Approved; versions verified in S6 | Architecture §2 |
| Hosting on Cloudflare Pages, `pages.dev` for now | Approved | Architecture §12 |
| Sources: Tanzil, Al-Quran Cloud, mp3quran.net v4, EveryAyah, YouTube | Approved; verified in Phase 1 | Architecture §3 |
| Defaults: Alafasy, Saheeh International | Approved | Spec §4 |
| No backend, no accounts, no admin dashboard in v1 | Approved | Spec §7, architecture §12 |
| Non-commercial | Approved | Spec §2 |
| Design direction "Paper and ink" | Approved | Design system |
| Dawah: owner-approved JSON, first speaker Amgad Samir | Approved | Architecture §12 |
| Default playback: whole-Surah + timings; per-Ayah for repeat and when timings are missing | Approved 2026-12-13; as built, repeat uses the timings (row below) | Spec §4.5 |
| JavaScript budget ≤ 200 KB gzip | Approved 2026-12-13; 152 KB at scaffold, 184.7 KB on reader pages after Phase 4, 187.5 KB after Phase 5, 192.6 KB after Phase 7, 196.2 KB after the Mushaf pages and playback scope, 189.6 KB after one Mushaf (2026-12-15; translations catalog and settings now load on demand) | Spec §5, architecture §9 |
| Tafsir v1: Al-Muyassar only | Approved 2026-12-13 | Spec §4.2 |
| Phone tests deferred to the phases that depend on them | Owner, 2026-12-13 | Phase 1 above |
| No contact email in the footer for now | Owner, 2026-12-13 | Spec §4.10 |
| Project folder `E:\Suhuf`, outside OneDrive | Done 2026-12-13 | Architecture §14 |
| English as the fallback for browsers that are neither Arabic nor English | Approved 2026-12-13 | Architecture §8 |
| Git, GitHub, CI and Cloudflare deployment all set aside for now (no commits either); build and preview locally only | Owner, 2026-12-13 | Phase 3 above |
| Three Ayah display modes: per line, Mushaf flow (the default since 2026-12-15; per line before), one Ayah | Owner request, 2026-12-13; default changed by the owner 2026-12-15; built | Spec §4.2, design system §5 |
| Lint and format with Biome (ESLint can't run with TypeScript 7) | Done 2026-12-13 | Architecture §2 |
| Quran face stays Amiri Quran 1.003 at the current size and spacing (KFGQPC Hafs declined; Amiri has no wider variant) | Owner, 2026-12-13; replaced by the next row | Design system §3.1 |
| Scheherazade New 4.500 is the default Quran face, at the same size and spacing; Amiri Quran stays selectable and remains the wordmark's face | Owner, 2026-12-13 (after Phase 4); built and verified | Design system §3.1 |
| Keep all 117 Al-Quran Cloud translations in `content/translations.json` for now | Owner, 2026-12-13 | Architecture §15 |
| Offer only recordings in Hafs an Asim (236 of mp3quran's 300): the text is Hafs, and timings follow each recording's riwayah | Built 2026-12-13 (follows from constraint 2 and the honest-sync rule) | Architecture §3 |
| Repeat-Ayah on the whole file's timings, not per-Ayah files | Owner, 2026-12-13 (after Phase 5); replaces the Phase 1 choice | Architecture §6, §15 |
| VBR recordings (25) followed from a file's start only, "lost" after a move within the file | Owner, 2026-12-13 (after Phase 5) | Architecture §6, §15 |
| Wordmark stays in Amiri (no image for now) | Owner, 2026-12-13 (after Phase 5) | Design system §3.1 |
| DigitalKhatt New Madina added as a third, selectable Quran face (OFL 1.1), with 0.28em word spacing; not the default: it lacks U+06EA and U+06EB (2 Ayahs, drawn by Scheherazade), and the owner's condition for default was a clean pass | Built 2026-12-13; default left to the owner | Design system §3.1, architecture §15 |
| Juz', Hizb, Half Hizb, quarter and page divisions from Tanzil's metadata, checked against the text's own marks | Built 2026-12-13 | Architecture §3 |
| Reciters are people: chosen Sheikh first, then recording; no style stuck to a name in any list | Owner, 2026-12-14; built | Spec §4.3, design system §5 |
| Featured reciters: Alafasy, Abdulbasit, Husary, Minshawi, Saad Al-Ghamdi, Maher Al-Muaiqly, Sudais, Shuraim | Proposed 2026-12-13; waiting for the owner | Architecture §15 |
| Dexie installed for My Library (part of the approved stack), loaded on demand only | Done 2026-12-14 | Architecture §7 |
| Ayah timings published in consecutive pieces are joined (first start to last end); an Ayah that comes back after another is still refused | Built 2026-12-14 (follows the honest-sync rule: only published times are used) | Architecture §6 |
| The Quran workspace: Surahs, the text and Reciters in one place (`/quran`); columns from 1200px, each collapsible, with "Focus on the text"; drawers below; `/reciters` leads into it ("Open in the Quran", Surah links) instead of repeating it | Owner request, 2026-12-14; built | Spec §4.2, §4.3; design system §5 |
| Mushaf pages (1–604, Tanzil's page divisions) shown as headed pages inside each Surah's reader, in all three display modes, not as 604 page routes: a page shared with the Surah before or after links to it, and the reader follows a recitation into the next Surah | Owner request, 2026-12-14; built (page routes would add 604 pages and a second reader for the same text) | Spec §4.2; design system §5 |
| The Surahs panel has tabs (Surahs, Juz', Hizb with its halves, Pages), each searchable by number, `2:255` or Surah name; they replace its "in order / by Juz' / by Hizb" arrangement (the Surah index keeps its own) | Owner request, 2026-12-14; built | Spec §4.1; design system §5 |
| "Play to the end of" the page, Juz', Hizb, half Hizb, Surah or Quran, chosen in the Reciters panel and saved; the default, the Quran, keeps playback as it was (on to the next Surah). It applies to "Play from Ayah N" and "Play from here"; Listen still plays the whole Surah | Owner request, 2026-12-14; built | Spec §4.4; architecture §6 |
| One Mushaf: the Quran tab opens the whole Mushaf at page 1 in Mushaf flow, `/quran/{surah}/` opens it at that Surah; at most 16 pages in the document, the text in 61 static files of ten pages; the Surah index moves to `/quran/surahs/` | Owner request, 2026-12-15; built | Spec §4.1–4.2, architecture §5.2 |
| Names and labels in the interface language only; two languages together only for the Quran text with its translation, translators' names, the wordmark and the language switch | Owner request, 2026-12-15; built | Spec §4.1 |
| A translation switch in Ayah per line and One Ayah (remembered); One Ayah centred in the reading area, without a band | Owner request, 2026-12-15; built | Spec §4.2, design system §5 |
| Playback "A range": From a page, Juz', Hizb or Surah To a page, Juz', Hizb or Surah, its bounds and Ayah count shown before playing; stops at its end | Owner request, 2026-12-15; built | Spec §4.4, design system §5 |
| The Sheikh list as one keyboard listbox, announcements for Playback changes, short dismissible guides (the Mushaf, the range) | Owner request, 2026-12-15; built | Spec §4.2–4.3, architecture §10 |
| "Recited by … · Change" leaves the reader (kept on the Surah index); "Choose what to play" stays in the full player only | Built 2026-12-15, following from one scrolling Mushaf (reachable only at its top); either can return if the owner wants | Spec §4.3–4.4 |
| The panels keep their logical sides: Surahs at the start (right in Arabic, left in English), Reciters at the end | 2026-12-14, as asked for Arabic; English mirrors it, and can be swapped if the owner prefers | Design system §5 |

---

## 5. Progress log

| Date | Phase | Entry |
|---|---|---|
| 2026-12-13 | 0 | Workspace inspected (empty). Sources researched and their terms checked. CLAUDE.md, specification, architecture, design system and roadmap drafted. |
| 2026-12-13 | 0 | Owner approved the plan and answered the open questions (pages.dev, Saheeh International, Alafasy, verifiable Tafsir only, Sheikh Amgad Samir, footer contact, GitHub). |
| 2026-12-13 | 1 | Automated spikes run with Python, curl, Edge 159, Firefox 162, WebKit 27.2 and a portable Node 26.15. All pass or partially pass, except cdn.islamic.network downloads (no CORS). Three toolchain adjustments adopted. Phone test page prepared in `spikes/phone-test/`. Docs updated with findings. |
| 2026-12-13 | 1 | Owner closed Phase 1: approved the default playback mode, the 200 KB budget and Al-Muyassar for v1; deferred the phone tests; moved the project to `E:\Suhuf`; no footer email for now. |
| 2026-12-13 | 2, 3 | Application scaffolded by hand (Next 16.5.1, React 19.3.1, TypeScript 7.0.2, next-intl 4.17.2, Tailwind 4.3.5, Vitest 5.1.2, Playwright 1.66.0, pnpm 12.29.0). `/` chooser, `/ar/` and `/en/` home with header, footer, theme and language switches. Design tokens and fonts in code. 38 unit tests (contrast, message parity) and 13 Playwright tests (redirects, `lang`/`dir`, client-side language switch keeping the theme, theme persistence, axe in both languages and themes, no console errors) pass against the static export and the dev server. First-load JS 152 KB gzip. Found and worked around a Next 16.5 export bug on Windows (architecture §12). |
| 2026-12-13 | 2, 3 | Owner approved the English fallback and kept the Arabic copy; chose local-only Git and deferred GitHub, CI and Cloudflare. Built the rest of Phase 2: primitives, static player (bar and full player), Ayah block, Surah row, and the dev-only `/design` page. Added Biome, the Tanzil text pipeline (pulled forward from Phase 3), the About and sources page and a bilingual 404. Fixed two class conflicts found in the browser (docked bar not fixed; pressed-button color). 65 unit tests pass. Of 28 Playwright tests, 21 run and pass against the export (where `/design` correctly returns 404) and 27 against the dev server (including `/design`, axe-clean in all four combinations). First-load JS still 152 KB gzip. |
| 2026-12-13 | 2 | Owner reviewed `/design` and asked for three Ayah display modes; set Git and GitHub aside entirely (no commits). Built `AyahView` (Ayah per line, Mushaf flow, one Ayah) and `AyahDisplaySwitch`, driven by one `current`/`position` contract, with a one-Ayah fallback when nothing plays (reader's place, a plain notice, manual previous/next). `/design` previews them live on Al-Fatiha, Al-Mulk and Al-Ikhlas with a stand-in for the player. Fixed in the browser: switching modes lost the place (now scrolls back to it); justified Arabic on narrow phones opened wide gaps (now justified from 640px only). 66 unit tests pass (a new one checks every Surah's display text against Tanzil). Of 32 Playwright tests, 21 run and pass against the export and 31 against the dev server, including axe in every mode, language and theme. The modes ship to visitors with the Phase 4 reader; their JavaScript cost is measured then. |
| 2026-12-13 | 2 | Owner asked to replace Amiri Quran with KFGQPC Uthmanic Script Hafs. Checked before switching. Official download (qurancomplex.gov.sa/fonts; versions 3.0, 2.2 and 0.13 all hash-checked): the font's embedded licence allows free use, copying and distribution, and forbids any modification, so the TTF would have to ship as-is (no WOFF2, no subsetting; 149 KB gzip against Amiri's 78 KB). It covers every character Tanzil uses. **Blocker:** the font follows the Complex's own text, where U+0652 is the round "letter not pronounced" sign and the sukun is U+06E1. Tanzil uses U+0652 for the sukun and U+06DF for that round sign. With Tanzil's text, all three versions draw every sukun (6,007 Ayahs) as the "not pronounced" sign. They draw U+06DF (2,240 Ayahs in 89 Surahs) as a large black dotted circle. Re-encoding Tanzil's text or editing the font are both ruled out (CLAUDE.md; the font licence). No project file changed; waiting for the owner's decision. |
| 2026-12-13 | 2 | Owner stayed on Amiri and asked for its wider variant. There is none: the official 1.003 release has the Amiri text face, Amiri Quran and Amiri Quran Colored, and over all 6,236 Ayahs all three set Tanzil's text at the same width. Our file is byte-identical to that release. Shown mockups of larger and airier settings, the owner kept the current size and spacing, so the font and its settings are unchanged. Then checked the three display modes in ar/en × light/dark × desktop/phone (24 combinations, by eye and by pixels). Found and fixed two defects. (1) In Mushaf flow the highlight, painted line by line, covered kasras, tails and the foot of the end-of-Ayah sign on the line above, the Ayah's own included; it is now painted beneath all the text, with no layout change. (2) Pause marks, the sajdah sign and the rub el hizb, which Tanzil writes as separate tokens, could start a line on their own; they now stay with their word, without changing a character. 70 unit tests pass (new: every Ayah's text comes through the line-break segments unchanged, and no break falls before one of these signs). Of 35 Playwright tests, 34 run and pass against the dev server (new: the pixel comparison, with a check that it catches the old defect, and the signs' line test) and 21 against the export. First-load JS unchanged at 152.2 KB gzip. |
| 2026-12-13 | 4 | Built the Quran browser and reader (Phase 4 above). Added the approved stack's Zustand 5.1.0 and TanStack Query 5.108.7; self-hosted Scheherazade New 4.500 from SIL's release (hash-checked) as the reader's second Quran face; snapshotted Al-Quran Cloud's editions into `content/translations.json` (117 translations, 47 languages, plus Al-Muyassar, which covers all 6,236 Ayahs); added Juz' starts to `content/surahs.json` (the Quran text file is unchanged). Preferences store with a first-paint script, so a saved mode, face, size or index layout never flashes the default. `pnpm build` now checks every Ayah in the exported pages against Tanzil. Fixed in the browser: a deep link in the per-line mode landed about 90 Ayahs early because the translations arrived after the jump and pushed the text down (the reader now holds the Ayah in place until the reader scrolls); the English Surah heading used sizes outside the type scale; the index rows gained the Juz' range the spec asks for. 99 unit tests pass (new: search, preferences and the first-paint script, Ayah links and copy text, the translations list). 53 Playwright tests: 52 run and pass on the dev server and 39 on the export, each twice in a row, with Al-Quran Cloud mocked (new: both-language journey, deep links in every mode, no-flash checks with the app's scripts blocked, index, Tafsir dialog, share, errors with retry, axe on the index, reader and settings in all four combinations). The axe helper now waits for animations to end (a fade-in was reported as low contrast). First-load JS: 184.7 KB gzip on reader pages, 162.1 KB on the index, 157.7 KB elsewhere. **Not done:** Safari on a real iPhone. **For the owner:** review the list of translations offered (architecture §15). |
| 2026-12-13 | 4 | Owner reviewed Phase 4: made Scheherazade New the default Quran face (Amiri Quran kept as a setting and for the wordmark) and kept all 117 translations. Built: the faces swapped in `fonts.ts` and the CSS (`font-quran` follows the setting, new `font-wordmark`); preferences version 2, whose migration drops the Amiri that version 1 saved for everyone as its default (unit-tested, and the head script agrees). Verified Scheherazade in Edge: over all 114 Surahs, both modes with lines (per line, flow), 1280 and 390 px, its ink boxes overlap the next line's in 10–25 word pairs per setting against Amiri's 1,336–2,380, and the worst cases inspected at 3× do not touch. Neighbouring words never overlap. Pause marks stay with their word in all three modes (e2e, both faces). The flow highlight covers no ink in all three modes × Arabic/English × light/dark × desktop/phone, and on every Al-Mulk Ayah in both faces. The layering stays, since Scheherazade's band still reaches 2–3 of 30 Ayahs (e2e for each face). Checks: lint, typecheck, 104 unit tests, build with all 6,236 Ayahs verified, e2e 110 passed (dev, twice each) and 39 passed (export). Cost: reader pages now load both Quran faces (≈262 KB, cached), since the wordmark stays Amiri. |
| 2026-12-13 | 5 | Built the persistent player and Ayah sync (Phase 5 above). New: `scripts/snapshot-reciters.mjs` and `content/reciters.json` (Hafs only, codes not ids; EveryAyah folders matched by hand, only those with their own `bismillah.mp3`, since many folders have none); `lib/audio/` (engine, timing validation and Ayah lookup, saved session); the player store; the dock, bar and full player; the reader's listen row, Play from here and following. No new dependencies. Found and handled: (1) **seeks in VBR files are approximate.** Measured in Edge against the decoded file: constant-bitrate files land within ±20 ms, VBR files 0.2–1.3 s off while `currentTime` reports the requested time, so 25 recordings are followed from a file's start only, with a "lost" state after a move and "Play from the start". (2) A press of Listen before the recordings list arrived did nothing; it now waits and plays. (3) A highlight test raced the fake recitation under parallel load; the tests now record every highlight change and use the seek bar instead of waiting. Both audio hosts answer byte-range requests (206), which seeking needs. Checks: lint, typecheck, 132 unit tests (new: timing validation, Ayah lookup at the tolerance, per-Ayah sequences with the Bismillah, catalog invariants, VBR rules, session round trip and sanitizing); build with all 6,236 Ayahs verified; e2e 132 passed on the dev server and 100 on the export (twice each; 11 new player tests, including axe on the bar and full player in light and dark). Real audio in Edge: Al-Ikhlas with Alafasy follows the published timings, keeps playing across pages, and sets the lock-screen title; a VBR recording follows from the start, says so after a seek and follows again from the start. 24 screenshots (Arabic/English × light/dark × desktop/phone) with no console problems. First-load JS 187.5 KB gzip on reader pages; catalog (10.6 KB), engine (9.4 KB) and full player (11.2 KB) load on demand. **Not done:** locked-screen tests on real phones. **For the owner:** repeat-Ayah on timings, and the VBR handling (architecture §15). |
| 2026-12-13 | 5 | Owner approved repeat-Ayah on the whole file's timings and the VBR handling, kept the wordmark, and asked for an authentic Uthmani face (the default only if it passed every check cleanly), ranges and scope in the player, and a calmer Surah index with Hizb grouping. Built: (1) **DigitalKhatt New Madina** 0.1.0 (OFL 1.1, unmodified) as a third selectable Quran face, with 0.28em word spacing for this face only. It is not the default: it has no glyph for U+06EA and U+06EB (11:41 and 12:11, which Scheherazade draws), and without the extra spacing overhangs touched the next word in 73–143 word pairs per setting (design system §3.1). (2) **Divisions** from Tanzil's `quran-data.xml` into `content/quran-divisions.json`, checked at build time against the text's own ۞ marks; they differ in one place (quarter 106), where the text's mark wins and the build names it. (3) **"Choose what to play"** in the reader and the full player: Ayahs from one to another, a page, a Juz', a Hizb, half or a quarter of a Hizb, this Surah only or continuing, playing only what the recording can play exactly and saying what it can't. (4) **Surah index:** one search field, one row of controls, grouped by Juz' or Hizb. Checked with Phases 6 and 7 (rows below). |
| 2026-12-14 | 6 | Built the Reciters library (Phase 6 above): 220 reciters, 440 reciter pages, the featured row (a proposal), search by name in both scripts, and the phone's section bar. **Timings checked one by one:** the first real-audio smoke run failed 30 recordings, all on "Following verse by verse": the catalog listed Surahs as timed whose published timings the player refuses. `scripts/reciter-timings.mjs` now fetches and validates every timed Surah (21,777 requests, about 45 minutes). Its first run dropped 3,541 Surahs. A closer look at all 3,453 dropped for a "bad entry" found two cases. 2,585 publish an Ayah in pieces that follow each other (median gap 0.9 s, 95th percentile 4 s; the longest are mujawwad recordings where the Sheikh recites an Ayah twice in a row); `validateTimings` refused them, at runtime too, so even Alafasy's As-Saffat was never followed. It now joins such pieces, from the first one's published start to the last one's published end, and those Surahs are back. The other 868 have an Ayah that comes back after another (a reciter going back over a passage), which "play from here", ranges and repeat can't place, so they stay refused, with the 88 marked incomplete. Result: 225 of 236 recordings keep timings (20,821 Surahs); three small recordings keep none. One oddity left as published: Ibrahim Al-Dosari's second recording gives Ibrahim 22 one 40-minute piece. **Exit check:** `pnpm smoke:reciters` plays all 236 recordings through the app with real audio from mp3quran.net and EveryAyah, each stating the sync the catalog promises: 228 passed the first time and 8 on the retry (their first attempt never started within 60 seconds: slow downloads); none failed. |
| 2026-12-14 | 7 | Built My Library (Phase 7 above). Dexie 4.4.7, part of the approved stack, loaded on demand with the library code (32.8 KB gzip); the rest of the site loads none of it. One toast region for the site. Checks: lint, typecheck, 181 unit tests (new: the library's model, backup format and limits; Sheikhs); build (682 pages, all 6,236 Ayahs verified); e2e 100 passed on the dev server and 82 on the export (10 new: journeys 3 and 4, a browser restart with IndexedDB kept, the queue saved as a playlist, Continue listening from the home page, the backup round trip and malformed files, axe in both languages and themes). In Edge (desktop in Arabic and English, phone in Arabic): an Ayah bookmark, a favorite reciter and a playlist made and played, no console problems. First-load JS 192.6 KB on reader pages, 173.4 KB on My Library. |
| 2026-12-14 | 4–6 | Owner asked for one Quran workspace instead of separate reading and reciter pages and cramped choosers. Built: `/quran` pages sit in a layout with the **Surahs** panel (search, Makki/Madani, in order, by Juz' or by Hizb; the open Surah marked), the text, and the **Reciters** panel (the reader's Sheikh with their recordings, then every Sheikh by name: search, featured, by letter). From 1200px they are columns, each collapsible, with "Focus on the text" for both, remembered and applied before the first paint. Below that they are drawers from either edge, opened from the reading toolbar, which keeps one row down to 320px. "Recited by … · Change" opens the Reciters panel; the settings panel's reciter section and the modal picker are gone. **`/reciters` leads into the workspace:** "Open in the Quran" (replacing "Use in the reader") opens the Surah index with that recording, and each Surah's name opens that Surah with it; the panel links back to the Sheikh's page. No new dependency. Found and fixed in the browser: the Reciters column cut long names (rows now drop the monogram and wrap); the Arabic arrangement control wrapped (the panel's controls fill their width); a drawer focused its search, which would raise a phone's keyboard over the list; the index had no way back to a collapsed Reciters column (it now has the same "Recited by … · Change"); axe found the reciter line as an empty button before the catalog arrived; a run against the export caught a drawer opened right after the page loaded being closed again by the effect that closes drawers on navigation (it now acts only when the Surah changes; the drawer tests then passed 20 of 20 on the export). Three existing tests hovered an Ayah before late content moved it, and one pressed a disabled seek bar; they now wait. Checks: lint, typecheck, 185 unit tests (new: the saved columns and the head script); build (682 pages, all 6,236 Ayahs verified); e2e 110 passed on the dev server and 92 on the export (10 new in `workspace.spec.ts`: three columns and the marked Surah, collapse, focus and no flash with the app's scripts blocked, the index, both drawers in Arabic and English with their edges, a 320px toolbar, axe in all four combinations and on the drawers). Screenshots in Edge at 1280 and 1440 (English, Arabic), 768, 390 and 320, no console problems. First-load JS: 195.1 KB on reader pages, 169.1 KB on the Surah index; the panels' contents load only where shown. |
| 2026-12-14 | 4–6 | Owner asked for a numbered Mushaf in the workspace, division tabs in the Surahs panel and a playback scope in the Reciters panel. Built: **Mushaf pages** inside each Surah's reader, from Tanzil's page divisions (computed at build time, no new data): *per line*, a centered "Page 42" heading with its Juz' and Hizb; *Mushaf flow*, one sheet per page with its number at the foot; *one Ayah*, the page in the position line. A page shared with the Surah before or after links to it ("This page begins in…", "continues in…"), `#page-N` links land on a page, and the header gives the Surah's pages. Highlighting and following are unchanged; the reader follows a recitation into the next Surah unless the listener scrolled away (or prefers reduced motion). **Surahs panel tabs:** Surahs, Juz', Hizb (with its halves) and Pages, each with one search field (number, `2:255`, or a Surah's name), grouped under sticky Juz' headings, the division being read marked; they replace the panel's arrangement control. **Reciters panel, Playback:** "Play to the end of" the page, Juz', Hizb, half Hizb, Surah or Quran (saved; the Quran is the default, so nothing changes for anyone who doesn't choose), a summary of the range and the recording that will play (another of the same Sheikh's, or the default, named before playing), and "Play from Ayah N"; "Play from here" on an Ayah uses the same choice. The player names a half Hizb as "First/Second half of Hizb N". No new dependency. Found and fixed in the browser: after a jump to a page the tail of the Ayah above was taken as the place (the place is now the first Ayah fully below the toolbar, or one filling half the screen, the same rule the mode switch uses); the summary line ran its notes together; Arabic screen-reader text used a Latin comma; the Hizb and Pages lists cut the Ayah number off long names. Checks: lint, typecheck, 193 unit tests (8 new: the pages of each Surah, every Ayah on exactly one of 604 pages, `#page-N`, the scopes' ranges, recordings and skipped Surahs, the saved choice); build (all 6,236 Ayahs verified); e2e 118 passed on the dev server and 100 on the export (8 new in `mushaf.spec.ts`: page markers in all three modes, shared pages, the tabs and their search, Arabic light and dark with axe, playing to the end of page 554 across Surahs 62 and 63, the default and Surah scopes, a substitution named). One design-page test failed once in a full dev run under load and passed 5 of 5 alone and in the next full run. Screenshots in Edge at 1280 and 1440 (English, Arabic, dark), 768 and 390, no console problems. First-load JS: 196.2 KB on reader pages (was 195.1), the Surah index unchanged at 169.1 KB. |
| 2026-12-15 | 4–6 | Owner asked for the Quran tab to open the whole Mushaf, names in one language, a translation switch, a calmer One Ayah, a From → To range and better keyboard and screen-reader support, within the 200 KB budget. Built: **one Mushaf** (`MushafReader`, `mushaf-view.tsx`): `/quran/` opens page 1 in Mushaf flow (now the default mode; preferences version 3 drops the old saved default), `/quran/{surah}/` the same Mushaf at that Surah's title; at most 16 pages in the document, the rest loaded ten pages at a time from 61 static chunk files (Tanzil's copyright block in each; the export check now reads them too), far ones dropped, the place kept by the reader itself; pages above join only once the reader goes up; a reload returns to the Ayah being read; one id per element across the Mushaf (`#page-42`, `#surah-18`, `#ayah-2-255`, `#ayah-255`). Each Surah begins with its title, Listen, Add to queue and Bookmark. The Surah index moved to `/quran/surahs/`. **One language** for names everywhere (Surah lists, Sheikh rows, tiles, reciter pages, the library). **Translation switch** in the toolbar (per line and One Ayah, remembered). **One Ayah** centred in the reading area, no band. **A range** in the Reciters panel's Playback, with its bounds, Ayah count and errors shown before playing. **Accessibility:** the Sheikh list is one listbox (arrows, Page Up/Down, Home/End, a letter, Enter), its groups named; Playback changes announced; two dismissible guides; focus moves inside the sticky columns no longer scroll the page (Chrome's sticky bug, `lib/focus.ts`). The reader's "Recited by … · Change" and "Choose what to play" were removed (decisions above); the old `surah-reader.tsx` was deleted (a copy is kept outside the project). **Found and fixed while testing:** on a slow phone a first tap during loading was lost, because the reader scrolled to the Surah's title after hydration (moving the toolbar between press and release; reproduced every time at 12× CPU slowdown): an inline script now sets the place while the page loads. Checks: Biome, typecheck, 207 unit tests, 133 e2e tests against the export (113 passed; the 20 skipped are the `/design` tests, which run only on the dev server), the export's Quran check (6,236 Ayahs in the 61 chunk files and both languages' 114 Surah pages), screenshots in both languages, light and dark, and at 320px. Budget: **189.6 KB** on reader pages (was 196.0 KB): the translations catalog and TanStack Query load only when a translation is shown, the reading settings on first open. **Not yet:** a check on real phones. |
