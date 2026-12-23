# Suhuf (صُحُف)

A free, non-commercial platform for Quran recitations, Hadith and Dawah videos. Arabic first, English complete. A static site, now at https://suhuff.vercel.app for testing, that needs no backend: one small optional service beside it (`worker/`) brings new Dawah videos in between builds. See [docs/](docs/) for the specification, architecture, design system, roadmap and [putting it online](docs/DEPLOYMENT.md), and [CLAUDE.md](CLAUDE.md) for the project's rules.

## Requirements

- Node.js 26 LTS
- pnpm 12: `npm i -g pnpm` (Corepack no longer ships with Node)
- Microsoft Edge, for the end-to-end tests (driven through Playwright's `msedge` channel, so no browser download is needed)

## Commands

| Command | What it does |
|---|---|
| `pnpm install` | Install dependencies (exact versions from `pnpm-lock.yaml`) |
| `pnpm dev` | Development server at http://localhost:3000. The Quran is at `/ar/quran/` and `/en/quran/`; the design review page is at `/ar/design/` and `/en/design/` (dev server only) |
| `pnpm build` | Static export to `out/`, then checks every Ayah in the exported pages against Tanzil's text, every Hadith against HadeethEnc's and every Dawah title against the channel's (`scripts/verify-*-export.mjs`); any difference fails the build |
| `pnpm serve` | Serve `out/` at http://localhost:4173, as Cloudflare Pages would |
| `pnpm lint` | Lint and format check (Biome); `pnpm lint:fix` applies safe fixes and formatting |
| `pnpm typecheck` | TypeScript check (strict) |
| `pnpm test` | Unit tests (Vitest): Quran text integrity, Bismillah split, line breaks, design-token contrast, message files, credits, number formatting, Surah search, preferences, Ayah links and copy text, the translations list, the recordings list, Ayah timings and the saved player session |
| `pnpm test:e2e` | Browser tests (Playwright + axe) against `out/`; run `pnpm build` first. To test the dev server instead (this also runs the `/design` tests), set `E2E_BASE_URL=http://localhost:3000` |
| `pnpm smoke:reciters` | Plays every recording offered through the app, with real audio and timings from mp3quran.net and EveryAyah (Phase 6 exit check; needs the network, about 10 minutes, against the export on :4173) |
| `pnpm content:quran` | Rebuild `content/quran-uthmani.json`, `content/surahs.json` and `content/quran-divisions.json` (Juz', Hizb quarters, pages) from the Tanzil files in `content/raw/` |
| `pnpm content:translations` | Refresh `content/translations.json` (the translations and Tafsir offered in the reader) from Al-Quran Cloud's edition list; review the change before using it |
| `pnpm content:reciters` | Refresh `content/reciters.json` (the recordings offered in the reader: Hafs an Asim only, with timed Surahs, matched EveryAyah folders and VBR files) from mp3quran.net API v4 and EveryAyah, checking every Surah's published timings (about 45 minutes at 8 requests a second); review the change before using it |
| `pnpm content:reciters-timings` | Check again, without a new snapshot, that every Surah `content/reciters.json` lists as timed has complete, valid timings on mp3quran.net, and drop those that don't (about 45 minutes); review the change |
| `pnpm content:hadith --files DIR` | Take a new snapshot of HadeethEnc.com into `content/hadith/` from its own Excel files (saved by hand from its downloads page into `DIR`) and its public API (topics, chains, references; about 5 minutes the first time, one request a second); needs Python 3 only. Review the change, then run the next one |
| `pnpm content:hadith-numbers --cache DIR` | Check again which numbers in the references are right, by comparing the Hadith's words with the text under that number, and write `content/hadith/confirmed-numbers.json` |
| `pnpm content:dawah` | Bring the channel exports in `YouTubeChannelsJSONs/` (made with `python youtube_channel_to_json.py --all`, by the owner; not committed) into `content/dawah/catalog/`, which is. `pnpm build` starts with it too ([docs/CONTENT_GUIDE.md](docs/CONTENT_GUIDE.md)) |
| `pnpm content:dawah-check` | Look for new videos: each channel's newest alone, written into `content/dawah/catalog/` to be read and committed. `--dry-run` writes nothing, `--every 2h` goes on looking; a scheduler can run it every hour or two. Uses `YOUTUBE_API_KEY` if it is set |
| `pnpm content:dawah-feeds` | The way without an export: read the channels from YouTube, with `YOUTUBE_API_KEY` set (a free key) their whole archives, without it the latest 15 videos of each. Behind a proxy, set `NODE_USE_ENV_PROXY=1` |
| `pnpm live:deploy` | Put the live videos' Worker online at Cloudflare, or bring it up to date: after a change in `worker/` or a new channel. First: `pnpm exec wrangler login`. All steps: [docs/LIVE_UPDATES_PLAN.md](docs/LIVE_UPDATES_PLAN.md#2-setting-it-up) |
| `pnpm live:key` | Give the Worker its YouTube API key: typed when asked, kept by Cloudflare, never in a file |
| `pnpm live:hide LINK`, `pnpm live:show LINK` | Take one video out of the live ones at once, or bring it back |

## Layout

- `src/app/(chooser)/`: `/`, which sends visitors to `/ar/` or `/en/`
- `src/app/[locale]/`: every public page, in Arabic and English
- `src/app/global-not-found.tsx`: the bilingual 404 page
- `src/app/globals.css`: design tokens (colors, type scale, breakpoints)
- `src/components/`: primitives (`ui/`), Quran components (`quran/`), the player (`player/`)
- `src/messages/`: UI text, one file per language with the same keys
- `src/fonts/`: self-hosted fonts and their licenses (SIL Open Font License)
- `content/`: Quran text (generated from `content/raw/`, never edited by hand), Surah metadata, credits, the Hadiths (`hadith/`, a snapshot of HadeethEnc.com, never edited by hand), the reciters, and the Dawah section (`dawah/`: the scholars, shows and playlists by hand, `catalog/` by `pnpm content:dawah`)
- `worker/`: the live videos' Cloudflare Worker, its settings and its database's tables ([docs/LIVE_UPDATES_PLAN.md](docs/LIVE_UPDATES_PLAN.md))
- `YouTubeChannelsJSONs/`: where the owner drops the Dawah channels' exports; its files stay out of Git
