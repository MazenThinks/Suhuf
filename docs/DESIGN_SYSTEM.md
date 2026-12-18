# Suhuf — Design System

**Status:** Direction approved ("Paper and ink"). Phase 2 in progress: tokens, type scale and fonts are in code (`src/app/globals.css`, `src/lib/fonts.ts`) and every color pair below passes its contrast check. Components (§5) and the development-only `/design` review page are built and reviewed. Phase 4 added the Surah index, the reader page, its settings and the Tafsir dialog (§5).
**Last updated:** 2026-12-13

---

## 1. Direction: "Paper and ink"

*Suhuf* means pages or scrolls. The interface should feel like a well-made printed book, not an app dashboard: warm paper, dark ink, generous margins, thin rules instead of boxes, and one quiet accent color.

The Quran text is the most important thing on any page where it appears. Everything else (navigation, controls, metadata) steps back: smaller, lighter, and out of the reading line.

**What this means in practice**

- Few surfaces. Sections are separated by space and hairline rules rather than stacks of cards.
- One accent color, used for interaction and the current Ayah, never for decoration.
- No geometric Islamic patterns, gradients, glows, or stock photography. Respect comes from restraint and good typography.
- Modest headings. A page title is rarely larger than 28px; the Quran text is the largest type on the site.
- Motion only to explain a change (a panel opening, the highlight moving), never to entertain.

---

## 2. Color

Tokens are CSS variables on `:root` and `[data-theme="dark"]`. Components use tokens only, never raw hex values.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper` | `#F6F3EC` | `#121311` | Page background |
| `--paper-raised` | `#FBF9F4` | `#1A1B19` | Player bar, menus, sheets |
| `--paper-sunken` | `#EEEAE0` | `#0C0D0C` | Inputs, seek-bar track |
| `--ink` | `#1D1C1A` | `#ECE8DF` | Body text, Quran text |
| `--ink-muted` | `#5E5A52` | `#A39E93` | Secondary text, metadata |
| `--ink-faint` | `#8C877C` | `#6E6A62` | Disabled controls and decorative marks only. Never text that must be read, including placeholders (they use `--ink-muted`) |
| `--rule` | `#E3DED3` | `#2A2B28` | Hairlines, dividers |
| `--accent` | `#1E5D57` | `#7FBFB5` | Links, primary buttons, focus ring, progress |
| `--accent-soft` | `#E3EEEC` | `#1D2E2C` | Current-Ayah band, selected rows |
| `--gilt` | `#A9874A` | `#C9A867` | Ayah markers and the current-Ayah edge line only; never text that carries meaning |
| `--danger` | `#A3392B` | `#E08A7E` | Destructive actions, errors |
| `--sheet` | `#FCF9F1` | `#1C1A16` | A page of the Mushaf (flow mode): warm paper, dark vellum (2026-12-18) |
| `--frame` | `--gilt` 42% in `--sheet` | `--gilt` 34% in `--sheet` | The sheet's inner frame, its head rule and the Surah title's border; decorative only (2026-12-18) |

- The accent is a deep verdigris (an old ink color): calm, readable, and distinct from the usual green-and-gold.
- Dark mode is designed separately, not inverted: warmer near-black paper, slightly lower ink contrast to reduce glare during long night reading.
- **Contrast targets:** body and muted text ≥ 4.5:1 on `--paper` and `--paper-raised`; accent text ≥ 4.5:1; `--gilt` ≥ 3:1 (non-text only). Phase 2 verifies every pair automatically and adjusts the values if needed.
- **Verified 2026-12-13** (`tests/design-tokens.test.ts`, runs with `pnpm test`): in both themes, `--ink` and `--ink-muted` on all three papers, `--ink` on `--accent-soft`, `--accent` on both papers and on `--accent-soft`, `--paper` on `--accent` (button labels) and `--danger` on both papers all reach 4.5:1; `--gilt` and `--ink-faint` on `--paper` reach 3:1. No value needed changing. `--ink-faint` is 3.2:1 (light) and 3.5:1 (dark): enough for disabled controls, which WCAG exempts, but not for placeholder text, which WCAG counts as text, hence the change of use above.
- *2026-12-18:* `--ink` and `--ink-muted` on `--sheet` (≥ 4.5:1) and `--gilt` on `--sheet` (≥ 3:1) joined the same test, in both themes. `--frame` is mixed from `--gilt` and `--sheet` (`color-mix`) and carries no meaning.
- Tailwind's default palette is removed in code, so only these tokens exist as color utilities (`bg-paper`, `text-ink-muted`, `border-rule`…). The same applies to font sizes (§3.2) and weights (400 and 600 only).

---

## 3. Typography

### 3.1 Typefaces (all SIL Open Font License, self-hosted)

| Role | Face | Notes |
|---|---|---|
| Quran text | **Scheherazade New** (default, owner 2026-12-13), **DigitalKhatt New Madina** and **Amiri Quran** (reading settings) | All three are designed for Quranic text with full marks. Scheherazade and Amiri were verified in Phase 1 (S1): both cover every mark in Tanzil's text and render 20 difficult samples correctly in Chromium and Firefox; Safari pending the phone test. DigitalKhatt was checked after Phase 5 (below). |
| Arabic UI | **IBM Plex Sans Arabic** | Clear at small sizes; designed as a pair with Plex Sans. |
| Latin UI | **IBM Plex Sans** | Same family as the Arabic UI face, so mixed-language lines sit well together. |

Quran text is never set in a UI face, and UI text is never set in a Quran face (exceptions: Surah names in Arabic headings use the reader's Quran face, and the wordmark is always Amiri Quran, §11).

**Scheherazade New is the default (owner, 2026-12-13).** Amiri Quran stays selectable in the reading settings. Readers who chose Amiri keep it; the Amiri Quran that version 1 saved for everyone as its default is not carried over (preferences version 2, architecture §7). Checked before and after the switch (Edge, Chromium):
- *Line box.* At line height 2.2, Scheherazade's glyph box (ascent 1.34em + descent 0.70em = 2.04em) fits inside the line; Amiri's (1.82 + 0.63 = 2.45em) does not. Over all 82,459 words of Tanzil's text (canvas ink extents), 99% of words reach at most 1.36em above and 0.70em below the baseline in Scheherazade, against 1.77 and 0.74 in Amiri. The rare exceptions are tall stacks such as 33:4 ٱلَّٰٓـِٔى (1.69em) and the small meem under a tanween such as 4:114 إِصْلَٰحٍۭ (1.22em below).
- *Vowel and mark spacing.* All 114 Surahs were laid out in the reader in the per-line and Mushaf-flow modes, at 1280px and 390px, in both faces. For each word, the screen compared its laid-out box with its ink extents.
  - *Between lines* (bounding boxes, which over-report): Scheherazade has 10–25 word pairs whose ink boxes overlap the next line's, out of 88,695 words per setting. Amiri has 1,336–2,380.
  - *The worst Scheherazade cases, inspected at 3×* (17:71 at phone width, 21:5, 25:37, 6:144): the marks come close but never touch.
  - *Between neighbouring words on one line* (pause marks excluded; they sit over the space after their word): Scheherazade has no overlapping ink anywhere; Amiri has 3–7.
- *Pause marks* (§6.1, `lib/line-breaks`) stay on the line of their word in all three modes in both faces (e2e, at phone width).
- *Highlight layering.* The Mushaf-flow band is the glyph box plus a 0.12em shadow: 2.28em in Scheherazade, 2.69em in Amiri. Both are taller than the line, so the layering in `MushafFlow` stays.
  - *As built, the band covers no ink.* Measured by pixels on every Ayah of Al-Mulk in both faces and both themes at phone width, and in all three modes × Arabic/English × light/dark × desktop/phone.
  - *Without the layering,* it would cover ink in every Al-Mulk Ayah in Amiri, but in only 2–3 of 30 in Scheherazade (a few pixels of a kasratan). The e2e overpaint test runs on one such Ayah per face (Al-Mulk 23 and 3).
- *Cost.* Scheherazade's web file is 124,783 bytes; Amiri Quran's TTF (136,920 bytes) still loads on every page for the wordmark. A reader page now loads both, about 262 KB of Quran faces, cached after the first visit. Drawing the wordmark as an image would drop Amiri from pages without Quran text; that is a design decision for the owner and is not done.

**DigitalKhatt New Madina, an Uthmani face in the Madina Mushaf style (added after Phase 5, owner request).** The owner asked for an authentic Uthmani typeface, to become the default if it passed every check with Tanzil's exact text. It is offered as a reading setting, between Scheherazade and Amiri; it is not the default, for the two reasons in bold below. Checked in Edge (Chromium):
- *Source and licence.* The portable build from the DigitalKhatt project's `fonts-v0.1.0` release (`DigitalKhattNewMadina-VF.woff2`, 154,028 bytes, SHA-256 `55a95c5c5ac8f94a97536bfed34c31203879ed0f9226807ea968dfa7ee943b32`, source revision 76fec9e), unmodified, under the SIL Open Font License 1.1 with no Reserved Font Name. Credited on the About page.
- *Tanzil's encoding.* Unlike KFGQPC Hafs, it follows the same encoding as Tanzil: the sukun (U+0652) is drawn as the Madani jazm and U+06DF as the "not pronounced" sign, with no dotted circles anywhere in the 6,236 Ayahs. Final yeh is always drawn without dots, as in the Madina Mushaf; Tanzil's text writes every word-final yeh as U+0649 already (no word ends in U+064A), so no word is drawn differently from what it encodes.
- **Two marks are missing:** U+06EA and U+06EB (the small low and high stops in 11:41 and 12:11). The face list names Scheherazade second, so those two characters are drawn in Scheherazade, slightly different in weight from the letters around them.
- *Line box and pause marks.* Its glyph box (ascent 1.5em + descent 0.7em = 2.2em) equals the line height. Pause marks stay with their word in all three modes (e2e, phone width).
- *Highlight layering.* As built, the Mushaf-flow band covers no ink on any Ayah of Al-Mulk (pixels, light and dark, phone), and with the extra word spacing below it would not even without the layering. At the browser's normal spacing it did, in 19–20 of the 30 Ayahs: the band's 0.12em shadow reached across the 0.1em space into the next word. The e2e overpaint test checks the band as built on Al-Mulk 2.
- **Spacing between words.** Its space is only 0.1em wide (Scheherazade 0.27em, Amiri 0.29em): the font is made for DigitalKhatt's own justification, which widens it. With the browser's normal spacing, the long stroke of a kaf and other overhangs touched the next word in 73–143 word pairs per setting over all 114 Surahs (per line and Mushaf flow, 1280px and 390px; ink compared by pixels). Measured with extra word spacing: 11–38 pairs at 0.12em, 5–19 at 0.2em, 1–3 at 0.28em. **0.28em is applied for this face only** (`--quran-word-spacing`), so its gaps are a little wider than the other faces'; the most frequent remaining case is 17:95 كَانَ فِى, by a few pixels. The other faces keep normal word spacing.
- *Cost.* 154 KB, loaded only when chosen (not preloaded).
- **For the owner:** making it the default is a decision about those two marks and the wider spacing (architecture §15).
- *Checked again 2026-12-18 (the owner asked to test an Uthmani face as the default, with zero glyph or mark regressions as the condition).* Coverage of the 70 distinct characters of Tanzil's text (fontTools, each face's character map): Scheherazade New and Amiri Quran miss none; DigitalKhatt New Madina 0.1.0 still misses U+06EA and U+06EB. Its project has since tagged `v1.0.0` (DigitalKhatt/madinafont, OFL 1.1): the repository holds the MetaFont sources, not a built font, and neither that tag nor its latest commit (7f72a13, 2026-12-10) defines either code point (its marks run U+06D6–U+06E9, U+06EC, U+06ED), so a newer build would not close the gap. KFGQPC Hafs is unchanged (its own encoding; no modification allowed). In the reader, DigitalKhatt draws correctly on the new sheet in both themes, with the highlight under every mark of the lines around it. **Result:** no Uthmani face passes; Scheherazade New stays the default and DigitalKhatt stays a choice in the reading settings. Nothing was added.

**Why Amiri Quran was kept before the switch (checked again 2026-12-13).** The owner asked for KFGQPC Uthmanic Script Hafs, then for a wider Amiri; neither is used:
- *KFGQPC Hafs* is built for the King Fahd Complex's own text encoding, not Tanzil's: with our text it draws every sukun as the "letter not pronounced" sign and Tanzil's U+06DF as a dotted circle, and its licence forbids changing the font (roadmap progress log).
- *There is no wider Amiri.* The official release has the Amiri text face, Amiri Quran and Amiri Quran Colored. Measured over all 6,236 Ayahs, all three set Tanzil's text at the same width (the text face 0.998× Amiri Quran, with a glyph box only 1.12em above the baseline against 1.82em, too short for stacked marks; Colored exactly 1.000×). Amiri Quran is the one made for the Quran.
- *Size and spacing stay as they are* (owner, 2026-12-13): 30px desktop, 26px phone, line height 2.2, normal word spacing. Mockups of larger and airier settings were reviewed and not taken. The reader's own size setting (Phase 4) is where a reader enlarges the text. The same values are used for Scheherazade New.

**In code:** files in `src/fonts/` with their licenses, loaded through `next/font/local`: Amiri Quran 1.003 (the TTF verified in S1; byte-identical to the official `Amiri-1.003.zip` release, SHA-256 `e2a47644762d16bdfb6d33e0d8db8c6ff30beae84150ef5a705316bbd829455c`), IBM Plex Sans 2.0.0 and IBM Plex Sans Arabic 1.1.0 (from IBM's npm packages, unmodified), Regular and SemiBold only. DigitalKhatt New Madina 0.1.0 (above), with its licence. Scheherazade New 4.500: `ScheherazadeNew-Regular.woff2` from SIL's official release, unmodified (SHA-256 `fd12c322cd8a0033d5c30b0a9fc0432e1d51288cd065f3f04a85a7974f1de3b7`, 124,783 bytes), with its license. Neither Quran face is preloaded: each downloads when text first uses it.
- `quran-text` and the utility `font-quran` (Surah names) use `var(--quran-face, var(--font-face-scheherazade))`. `html[data-quran-font='amiri']` sets `--quran-face` to Amiri Quran, and `html[data-quran-font='madina']` to DigitalKhatt with Scheherazade after it (for U+06EA and U+06EB) and `--quran-word-spacing: 0.28em`. Scheherazade alone gets `font-feature-settings: 'cv78' 1` (`--quran-features`), which draws its sukun as the Madani jazm so that it differs from U+06DF; the other faces do this by themselves.
- `font-wordmark` is always Amiri Quran.
- The UI face follows each element's `lang`: Arabic text gets Plex Sans Arabic first, Latin text Plex Sans first.

### 3.2 Scale

UI scale (px): `12 · 14 · 16 · 18 · 22 · 28`. Body text is 16 in English and 17 in Arabic, because Arabic has a smaller apparent size at the same nominal size.

| Style | English | Arabic | Line height |
|---|---|---|---|
| Caption / meta | 12–13 | 13–14 | 1.5 |
| Body | 16 | 17 | 1.6 (en) / 1.8 (ar) |
| Section title | 18, 600 | 19, 600 | 1.4 |
| Page title | 22–28, 600 | 24–28, 600 | 1.3 |
| Quran text (reader) | 30 desktop / 26 mobile | same | 2.2 |
| Translation under Ayah | 17 | — | 1.7 |

- Quran text size is user-adjustable from 20 to 44 px; the preference persists.
- The generous Quran line height leaves room for marks above and below the line without collisions.
- Weights: 400 and 600 only for the UI faces; no bold in Quran text.
- Numerals follow the locale preference (Eastern Arabic or Western).

### 3.3 Line breaks in Quran text

- Tanzil writes the pause marks (ۖ ۗ ۚ ۛ ۜ and the others, U+06D6–U+06DC) and the sajdah sign (۩) as tokens of their own after the word they belong to, and the rub el hizb (۞) before the Ayah it opens: 4,364, 15 and 199 of them, in 2,719 Ayahs. A browser would happily break a line at those spaces and start the next line with a lone pause mark. So each sign is kept on the line of its word, in every display mode (`AyahText`, `src/lib/line-breaks.ts`). Only wrapping changes: the characters on the page are Tanzil's, in order, unchanged (unit-tested for every Ayah).
- The end-of-Ayah sign is joined to the Ayah's last word by a no-break space and never wraps alone.

---

## 4. Space, layout, shape

- **Spacing scale (px):** `4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96`.
- **Reading column:** about 680px for the Quran reader, centered. Arabic text is set right-aligned (start-aligned in RTL), not justified, to avoid stretched words.
- **Content width:** 1120px max for index pages.
- **Breakpoints:** 640 (large phone), 900 (tablet), 1200 (desktop). The Quran workspace puts its panels beside the text from 1200 and in drawers below it (§5).
- **Radii:** 6px for controls, 10px for sheets and menus, full for avatars and pill toggles.
- **Elevation:** surfaces are separated with `--rule` hairlines. Only floating elements (the player pill, menus, dialogs) get one soft shadow. A Mushaf sheet's frame is drawn with inset hairlines, not a shadow.

### Navigation

- **Desktop/tablet:** slim top bar. Wordmark at the start; Quran · Reciters · Dawah · Library in the middle; search and settings (theme, language, text size) at the end.
- **Mobile:** top bar with wordmark, search and settings; bottom tab bar with Home · Quran · Reciters · Dawah · Library.
- The player bar docks above the bottom tab bar on mobile and at the bottom of the viewport on desktop. It only appears once something has been played. *Since 2026-12-18* it floats as a pill, 12px above them (§5).
- *As built (Phase 4):* the top bar has one section link, Quran, after the wordmark (`aria-current="page"` and `--accent` on Quran pages). The other sections, search and the bottom tab bar join as they are built.
- *As built (Phase 6):* from 640px the top bar has Quran · Reciters. Below 640px those links leave the top bar (two Arabic labels no longer fit beside the wordmark and settings at 360px) and the **bottom tab bar** appears: Home · Quran · Reciters, each an icon (house, open book, sound lines) over a 12px label, the current one in `--accent` with `aria-current="page"`, on `--paper-raised` above a hairline, with the phone's safe-area inset below. Its height is `--tabbar-height` (0 from 640px); the docked player bar sits on top of it, and toasts and the return button sit above both. Dawah, Library and search join it as they are built.
- *As built (Phase 7):* **My Library** joins both: the top bar's third link from 640px, and the fourth tab below it (Home · Quran · Reciters · My Library; the library icon, a shelf of books). Four tabs fit at 320px in both languages without wrapping; no label is shortened.
- *Pinned (2026-12-18, the owner's request):* the top bar stays at the top of the screen while the page scrolls (`position: sticky`, on `--paper` over a hairline, above the page's own sticky parts). It is 48px tall (`--header-height`) and spans the window, so the wordmark and the settings sit near its edges. Everything else that sticks goes under it: the reader's toolbar and the workspace's columns use `--header-height` as their top, and `html` has `scroll-padding-top: var(--header-height)`, so a jump to an Ayah, a shared link and the returning place never land behind it.
- *Volume (2026-12-18, moved the same day):* first at the end of the top bar; on the owner's second pass it moved down into the player bar (below), so the top bar holds only the wordmark, the sections, the language and the theme.

---

## 5. Key components

**Player bar** (persistent)
- Collapsed: recording title (Surah + reciter), play/pause, next, a thin progress line along the top edge. Tapping it opens the full player.
- Full player (bottom sheet on mobile, side panel on desktop): seek bar with times, previous/next Ayah (only when the recording supports it), previous/next Surah, speed, repeat mode, volume (desktop), queue, sync status, download (only when allowed).
- Sync status is plain text: "Following verse by verse" or "Verse-by-verse following isn't available for this recording".
- *As built (Phase 5):* the bar shows the Surah and reciter, play/pause (a spinner while loading) and next Surah, with the progress line along its top edge; the whole title area opens the full player (`aria-haspopup="dialog"`). The full player is a modal `<dialog>`: a sheet from the bottom on phones, a panel along the inline end from 768px. Top to bottom: title, reciter, "Ayah 2 of 4"; an error line with Retry when a file fails; the seek bar (left to right in both languages, with what is buffered drawn under it) and times; previous Surah, previous Ayah, play/pause, next Ayah, next Surah (the Ayah buttons only when the recording can go straight to an Ayah); speed, repeat (one button cycling off → this Ayah → this Surah → the queue, "this Ayah" left out where it can't work), mute and volume (from 768px), the queue toggle; "Continue to the next Surah"; the queue (current item marked, move up/down, remove); the sync status line, with "Play from the start" and "Switch to a recording that has it" where they apply; close and stop (X) at the top. Download waits for Phase 10. The page reserves the bar's height (`--player-height`) so it never covers the footer, a toast or the return button.
- *As built (after Phase 5, owner request): ranges and scope.* A "Choose what to play" button (book-and-sound icon) opens the **play chooser** in the full player, and the reader offers the same chooser under its listen row (a ghost button with `aria-expanded`). The chooser, top to bottom: *Play* (a native select: This Surah · Ayahs of this Surah · A page of the Mushaf · A Juz' · A Hizb · Half a Hizb · A quarter of a Hizb); the numbers (From Ayah and To Ayah, or one number for a division), each with its valid range under it and digits accepted in either script; one line saying what that is ("From Al-Baqara, Ayah 142, to Al-Baqara, Ayah 252", and "3 Surahs" when it crosses Surahs); the recording that will play it ("Recited by Mishary Alafasy · Murattal"), or why another one will, or that none can, in a polite status line; *When it ends* (Stop, the default · Repeat it · Play what follows); then Play and Add to queue, both disabled when nothing can play it. A selection that crosses Surahs becomes one queue item per Surah, marked as one part.
  - The bar's subtitle and the queue show the part ("Page 554 · Ayahs 1–4 · {reciter}"); the seek bar, times and "Ayah n of m" count within the range, not the whole file.
  - The repeat button reads "Repeat: this selection" when the item is part of one. "Continue to the next Surah" became *When the queue ends*: Stop · Play what follows (a segmented control).
- *Volume in the bar (2026-12-18, the owner's request):* from 900px the bar holds the volume before play/pause: a mute button (`aria-pressed`; the volume icons from silent to loud; at 0 it restores half volume) and an 80px slider (`accent-color: --accent`), grouped and labelled "Volume" (`components/player/volume-control.tsx`, the same control as the full player's). Both change the player's own volume and mute, so they always agree, and the choice is kept. Below 900px there is none in the bar: phones and iOS ignore a page's volume.
- *Floating pill (2026-12-18, the owner's third pass):* the docked bar is no longer a full-width strip but a pill floating 12px (`--player-gap`) above the bottom edge or the phone's section bar: fully rounded, a `--rule` hairline, `--paper-raised` at 95% with a light backdrop blur, the floating shadow, 60px tall and at most 640px wide (a Mushaf page's width), 8px (16px from 640px) from the sides. It is centered over the text: on Quran pages between the workspace's open columns (the workspace publishes their widths as `--workspace-start` and `--workspace-end`), so it never covers a column, and over the window elsewhere. The progress line runs along its lower edge, inside the curve (28px from each end). `--player-height` (what the page, the columns, toasts and the return button keep clear of) is the pill's height plus the gap.
- *Quiet while playing (2026-12-18, the owner's request):* three seconds after a recitation starts playing steadily, with the full player closed, the bar settles into a quieter strip: `--paper` without its shadow (the text's own background), the title in `--ink-muted` and regular weight, the reciter line kept for screen readers only, play/pause as a plain `--accent` icon, and the volume and next button faded out (opacity only, so they keep their place and stay in the accessibility tree). It keeps its height, so nothing on the page moves. *Since the pill (2026-12-18):* quiet, it narrows to a 320px capsule on `--paper` at 90% without its shadow (the hairline lighter); the faded controls fold to no width (`overflow: hidden`, still in the accessibility tree), and the width eases over 300ms like the fades. Hover, a tap or keyboard focus anywhere in it brings everything back at once; pausing, loading, an error or opening the full player end the quiet state. The fades last 300ms and are instant with reduced motion. (A Tailwind variant, `quiet:`, styles it: `[data-player-quiet]` not hovered and not holding focus.)
  - Plain-language states: "Stopped: this recording can't play what follows exactly."; "This recording can't start or stop at an Ayah of this Surah, so these Ayahs can't be played on their own." (with the switch action in the reader); and, after a move within a VBR file, "… so it plays on to the end of the Surah".
- Sync status lines as built: "Following verse by verse"; "Following verse by verse, one file per Ayah (EveryAyah)"; "Following verse by verse. This recording can't be followed after moving within it" (VBR files, architecture §6); "Verse-by-verse following stopped: after moving within this recording, its exact place isn't known"; "Loading the verse timings…"; "Verse-by-verse following isn't available for this recording".

**Ayah block** (reader)
- Arabic text, with the end-of-Ayah sign and number set inline as in a Mushaf.
- Translation below in the UI face, `--ink-muted`, with the translator credited once per page.
- Actions appear on hover/focus (desktop) or from a "more" button (touch): play from here, bookmark, copy, share, Tafsir. Pages show only the actions that work.
  - *As built (Phase 2):* with a mouse or trackpad, the actions are a small floating toolbar on the Ayah's bottom edge at the inline end, shown on hover or keyboard focus. It takes no space, so Ayahs stay close and nothing moves. On touch screens the row is always visible under the Ayah.
  - *As built (Phase 5):* "Play from here" joins the row first wherever the recording can go straight to the Ayah.
  - *As built (Phase 4):* the reader offers copy, share link and Tafsir; play joins in Phase 5 and bookmark in Phase 7. Three icons fit under each Ayah on a phone, so the row stays visible there; a "more" button is reconsidered when there are five. **Copy** puts the Ayah exactly as shown, then its translation with the translator in brackets (when one is shown), then the reference ("Al-Mulk 67:3", "سورة الملك، الآية ٣") on separate lines. **Share link** opens the system share sheet on touch screens and copies `…/quran/67/#ayah-3` elsewhere. Each confirms with a toast.
- **Current Ayah:** `--accent-soft` background band plus a 2px `--gilt` line on the inline-start edge, with a 200ms ease. No yellow highlighter, no bold, no size change: the text must not shift while being read.

**Ayah display modes** (reader; built in Phase 2 as `AyahView` and `AyahDisplaySwitch` in `src/components/quran/ayah-view.tsx`)
- **Switch:** three radio buttons in one segmented control, each with an icon and a visible label: *Ayah per line* (rows icon), *Mushaf flow* (justified-text icon), *One Ayah* (focus icon). Arrow keys move between them; the selected one is `--paper-raised` with `--accent` text on a `--paper-sunken` track. Switching never loses the place: the page brings the Ayah being recited (or the reader's place) near the top. *Since 2026-12-18* the switch keeps its own width in every mode and a label never wraps (each option at least 76px with its label), so nothing in the toolbar moves when the mode changes; a mode picked with a pointer lets go of focus once chosen, so the arrow keys then belong to the page (One Ayah's stepping, else scrolling), while a mode chosen from the keyboard keeps focus on the switch.
- *In a narrow toolbar (with the workspace, 2026-12-14):* the toolbar also holds the two panel buttons, so the switch shows icons only, each label kept for screen readers and as a tooltip (until 2026-12-18 the chosen mode kept its label; it went to make room for the panel buttons' labels). Since 2026-12-18 this follows the toolbar's own width, not the window's: icons only below 624px (39rem, a container query), labels under the icons from there. The toolbar stays one row down to 320px.
- **One contract for all three:** `current` is the Ayah being recited (0 is the Bismillah heading, `null` when nothing in the Surah plays); `position` is the reader's place when nothing plays. The highlight is always the same visual idea, `--accent-soft` behind the Ayah, and nothing moves or resizes when it changes (200ms ease); One Ayah, where it is the only Ayah on screen, has none (2026-12-15). `aria-current` marks it for screen readers.
- **Ayah per line**: the Ayah block above, one per line, translation under each, Bismillah heading above Ayah 1. Current Ayah: the band with its `--gilt` line.
- **Mushaf flow** (the default since 2026-12-15): one paragraph of Quran text, the Ayahs separated by the end-of-Ayah sign and number (kept on the line of the Ayah's last word). Justified from 640px up; start-aligned on narrow phones, where justification opens wide gaps. Current Ayah: `--accent-soft` drawn behind its words only, wrapping cleanly across lines (`box-decoration-break: clone`, rounded), extended by a shadow rather than padding so no word moves; its end-of-Ayah sign turns `--accent`. The highlight is painted beneath all the text of the paragraph, the Ayah's own included: the Quran face's glyph box (2.45em) is taller than the 2.2 line height, so a highlight painted in the normal order covered the kasras, tails and the foot of the end-of-Ayah sign on the line above (found in the 2026-12-13 check; a Playwright test compares the flow with and without the highlight, pixel by pixel). No gilt line here: an inline span has no edge to put it on. Arabic only; a one-line note points to the other two modes for the translation.
- **One Ayah:** "Ayah 7 of 30" above, the Ayah centered in the Quran face at 32px (40px from 900px), its translation centered under it, its actions always visible, then previous/next buttons whose arrows follow the interface direction. While a recitation plays it shows the Ayah being recited; the Bismillah is shown as a heading above Ayah 1. *Since 2026-12-15:* the view fills the reading area under the toolbar and the Ayah sits in its middle, both ways (a calm focal point), with no band behind it: it is the only Ayah on screen, and `aria-current` still marks it. Each new Ayah fades in (opacity only, 200ms). **When nothing is playing** it shows the reader's place (the last Ayah played or opened, else Ayah 1) without a band, the line "Nothing is playing. Use the buttons or the arrow keys to move between Ayahs; when a recitation plays, this view follows it.", and the buttons step through the Ayahs by hand. *Arrow keys (2026-12-18, the owner's request):* Left and Right step like the buttons, in the direction their arrows point (in English Right is the next Ayah, in Arabic Left), and the buttons carry them in `aria-keyshortcuts`. The keys are left alone with a modifier, inside a field, a select, a slider, a listbox, a radio group or any other control that uses arrows, and while a dialog is open. The position line is announced to screen readers when stepping by hand, and kept silent during playback so it never talks over the recitation. *While a recitation plays or is paused (2026-12-18, the owner's report of the two fighting):* a step moves the recitation itself to that Ayah when the recording can go straight there within the item playing (exact timings in a file that seeks exactly, or one file per Ayah), playing or paused as it was, so the view and the audio stay one place; quick presses step from where the recitation now is. Otherwise (a VBR file, no timings, another Surah) the recitation pauses, a toast says so ("The recitation is paused. Play in the toolbar starts from this Ayah."), and the view steps on by itself: nothing pulls it back until playing starts again, another item or mode is chosen, or the reader presses "Return to the current Ayah" (shown in One Ayah while detached). The toolbar's Play then plays from the Ayah shown. A recording whose place isn't known (untimed, or lost after a seek in a VBR file) never pulls the view, so a step there moves the view alone, without pausing.
- **Mushaf pages** (2026-12-14, the owner's request): the text is marked where each page of the Madina Mushaf begins. *Ayah per line:* a heading centered between two hairlines ("Page 42", 14px semibold), with "Juz' 3 · Hizb 5" under it (12px, `--ink-muted`), 32px above it. *Mushaf flow:* each page is a sheet (`--paper-raised`, hairline border, `--radius-sheet`, 24px apart; *since 2026-12-18 (the owner's request for a calmer, more authentic Mushaf frame)* on `--sheet`, warm paper or dark vellum, 32px apart, with a second, inner frame: a 1px `--frame` line 5px inside the border, drawn as inset shadows so it takes no room and lies under the text and its highlight; the head's rule and the Surah title's border are `--frame` too): its head is "Page 42" (semibold) at the start and "Juz' 3 · Hizb 5" (`--ink-muted`) at the end over a hairline, the page's paragraph under it (the highlight works as below, within each sheet), and the page number centered at its foot as in a printed Mushaf (`--ink-muted`, hidden from screen readers, which have the heading). *One Ayah:* "Ayah 255 of 286 · Page 42". The headings are level 2, so a screen reader moves page by page. *Since one Mushaf (2026-12-15)* a page shared by several Surahs is one sheet, each Surah's title where it begins (the links "This page begins in Surah …" are gone). The Juz' and Hizb named are those of the page's first Ayah; a Hizb that begins inside a page keeps its ۞ in the text.
- **Following:** in the per-line and Mushaf modes the page scrolls only as far as needed to keep the recited Ayah in view, clear of a sticky header and the docked player bar. *Since 2026-12-18* a route or link that opens a place of its own while something is in the player (another Surah from the Surahs panel, a division, a shared Ayah) is a move like "Go to Ayah": the reader goes there and stops following, with "Return to the current Ayah" offered; until then it was pulled back to the recited Ayah, even when paused. With `prefers-reduced-motion` it doesn't follow by itself (spec §4.5). *As built (Phase 5):* scrolling by hand (or "Go to Ayah") stops the following; a "Return to the current Ayah" button (the default button, with an arrow-to-line icon and the floating shadow) then floats at the bottom center above the player bar while the Ayah is off screen, and pressing it centers the Ayah and follows again.

- **Translation switch** (2026-12-15): in Ayah per line and One Ayah, an icon button in the toolbar after the display switch (the languages icon, `aria-pressed`, pressed in `--accent` on `--paper-sunken`; "Show the translation" as its label). It shows or hides the translation without changing the layout and is remembered. Mushaf flow has no switch.
- **Guides** (`components/ui/hint.tsx`, 2026-12-15): a short note for a first visit, under the toolbar ("This is the whole Mushaf, page after page…") and above the range picker: a quiet card (`--paper-raised`, hairline, `--radius-sheet`), a lightbulb in `--accent`, "Tip:" for screen readers, 14px `--ink-muted` text and a small dismiss button (X) at the end; it fades in, except with reduced motion. Dismissed, it never returns on that device.

**Surah title** (2026-12-15, one Mushaf): where each Surah begins, a card (`--paper-sunken`, hairline, `--radius-sheet`) centred in the text: the heading in the interface language only (in Arabic "سورة الملك" in the Quran face; in English "Surah Al-Mulk", 20px semibold) and a meta line (its meaning in English · Makki/Madani · Ayah count, `--ink-muted`). "Bookmark this Surah" is a small icon button in its inline-end corner. It replaces the page's single Surah heading and the listen row below. *Until 2026-12-18* the card also had a row with Listen (primary) and Add to queue; the owner asked for quiet headings, so playing starts from the Reciters panel ("Play from Ayah 1"), an Ayah's own play button (per line and One Ayah) or a reciter's page, and a Surah joins the queue from a reciter's page or the full player's chooser.

**Listen row** (reader, Phase 5; replaced by the Surah title on 2026-12-15): under the Surah heading, a primary "Listen" button (Pause while this Surah plays; a spinner if pressed before the recordings list has loaded), "Add to queue" while another Surah is playing, and "Recited by {reciter}". *Since the workspace (2026-12-14):* "Recited by {reciter} · **Change**" is one button ("Change" in `--accent`, underlined) that opens the Reciters panel at its search (since 2026-12-15 only on the Surah index; the reader's panel and player bar say who recites); how a recording is followed is said in that panel. When the Surah plays without following, an info Notice says so under the toolbar, with one action: switch recording, or "Play from the start" after a move within a VBR file. Under the row, a ghost "Choose what to play" button opened the play chooser in place (until 2026-12-15; it stays in the full player).

**Notice** gains an `info` kind (Phase 5): the Info icon in `--ink-muted`, for states that are true but not errors.
- **Directions:** the Quran text is always right-to-left, in both interface languages; the translation follows its own language; everything else follows the interface.

**Surah row** (index)
- Number (in a small outlined Ayah-marker shape) · Arabic name in the Quran face · transliteration and meaning · Makki/Madani · Ayah count · Juz' range (added in Phase 4: the spec lists it). One row per Surah, list by default; a compact grid on wide screens.
- *As built (Phase 4):* in the grid view each row becomes a tile (`--paper-raised`, hairline border, `--accent` border on hover), one column on phones, two from 640px, three from 1024px. The view is applied with an `index-grid:` variant keyed to `<html data-index-view>`, so a saved grid shows from the first paint.

**Surah index** (`/quran/surahs/` since 2026-12-15, before at `/quran/`; Phase 4; calmer layout and Hizb added after Phase 5 at the owner's request)
- Title and one line of introduction, then one large search field (48px tall, a search icon at the start, the placeholder "Name, number or 2:255"; its label "Find a Surah" and the hint "By name or number, or a reference such as 2:255" are kept for screen readers). It matches the Arabic name without marks or letter variants, common Latin spellings ("baqarah", "yasin"), the meaning, the number, and `2:255`-style references, which add a "Go to Ayah 255 of Al-Baqara" link above the list. Digits may be typed in either script.
- Below it, one row of controls, their legends for screen readers only: *Revelation* (All · Makki · Madani) at the start; at the end *Arrange the Surahs* (In order · By Juz' · By Hizb) and *View* as two icon-only options (list, grid; their names stay as labels for screen readers and as tooltips). On a phone the row wraps into two. Then the live count ("114 Surahs"), announced politely.
- Grouped by Juz' or by Hizb, each division is a section: "Juz' 2" or "Hizb 3" as a heading, "Begins at Al-Baqara, Ayah 142" as a link to that Ayah, and every Surah with Ayahs in it (a long Surah appears under each division it spans). Hizb starts are the 60 Hizbs of Tanzil's quarter table (architecture §3).
- No match: the empty state with "Clear search", which also resets the filter and returns focus to the field.
- View and arrangement are saved, and applied before the first paint; search and filter are not.

**Segmented control** (`src/components/ui/segmented.tsx`)
- A fieldset of radio buttons drawn as one control, as in the Ayah display switch: `--paper-sunken` track, the chosen option `--paper-raised` with `--accent` text, arrow keys between options, visible focus ring. The legend is shown as a small semibold label above, or kept for screen readers only. With `iconsOnly`, each option shows only its icon; its label stays for screen readers and as a tooltip. With `fill` (the workspace's panels), it takes the full width in equal parts; with `columns={3}`, in rows of three (the six "Play to the end of" options).

**Reader page** (`/quran/` and `/quran/{n}/`, Phase 4; one Mushaf since 2026-12-15)
- Reading column (680px), centered: the toolbar, the guide, then the Mushaf, each Surah with its title (above). *Until 2026-12-15:* an "All Surahs" back link, one Surah heading (in English the Arabic name above "Surah Al-Mulk") and a meta line with its Juz' and pages.
- **Toolbar**, sticky under the top bar (at the top of the screen until the top bar was pinned, 2026-12-18): the display switch and a settings button (`aria-expanded`). It is a labelled region ("Reading controls"). *In the workspace (2026-12-14):* the Surahs panel button at its start, then the switch, settings, "Focus on the text" (wide screens only) and the Reciters panel button at its end (Quran workspace, below). *Since 2026-12-18* it is a three-part grid (start · middle · end), the middle group (switch, translation, settings, focus) centred whatever the panel buttons' widths, and the translation button keeps its place, invisible, in Mushaf flow, so no mode moves, resizes or wraps anything (63px tall on desktop, 55px on phones, in every mode). The three parts sit 4px apart.
- **Play** (2026-12-18, the owner's request): an icon button at the toolbar's end, before the Reciters button (the `accent` icon button: a ghost button with its icon in `--accent`, `--paper-sunken` on hover, so the toolbar's one action reads first without a filled shape). One press plays from where the reader is (the first Ayah that begins below the toolbar, or the Ayah shown in One Ayah), with their recording, to the end of what the Reciters panel's *Play to the end of* chose, as that panel's "Play from Ayah N" does; it is the way to start in Mushaf flow, whose Ayahs have no buttons, and the same in every mode. Its name, also its tooltip, says from where: "Play from Al-Mulk, Ayah 5". While a recitation plays or loads it is Pause ("Pause the recitation", the pause icon); paused with the Ayah it stopped at still on screen, it resumes ("Resume the recitation"); paused elsewhere, it plays from the reader's place again. The play icon is not mirrored in Arabic (media controls keep their direction). *Room on phones:* in a toolbar narrower than 39rem the display switch's options are 36px (icons only), and under 19.5rem (phones under 344px) the toolbar's icon buttons and those options are 32px (still above the 24px minimum target), so the one row holds at 320px.
- **Reading settings** open as a panel inside the toolbar (it scrolls if taller than 60% of the screen; Escape closes it and returns focus to the button): *Translation* (a native select: "No translation", then the translators grouped by language, English first), *Quran typeface* (Scheherazade New, the default · DigitalKhatt Madina · Amiri Quran), *Text size* (a slider from 20 to 44px in steps of 2, its value beside the label, "Default size" to reset), *Go to Ayah* (a number field with the valid range under it; an out-of-range number marks the field invalid instead of moving).
- Then the text in the chosen mode, and the Tanzil and translator credit under it. (The previous/next Surah links went with one Mushaf: the next Surah follows on the page.)
- While the translation loads, a quiet line says so; if it fails, the error state says the Arabic text is complete and offers "Try again". The translation never shows under another translator's name: while a new one loads, none is shown.

**Quran workspace** (`/quran` and `/quran/{n}/`, 2026-12-14, the owner's request; `components/workspace/`)
- Three parts: the **Surahs** panel, the page (the text, or the Surah index), the **Reciters** panel. The Surah index has no Surahs panel: the page is the list of Surahs. The Surahs panel ends with a link to it, "All Surahs, with their meanings".
- **From 1200px:** the panels are columns beside the text, 304px (Surahs, at the start: the right in Arabic, the left in English) and 336px (Reciters, at the end), and 320px and 368px from 1440px, where the text keeps its full column beside both (widened twice on 2026-12-18 so controls and names have room: 256px and 288px before, then 288px and 320px), on `--paper` with a hairline toward the text. Each is sticky under the top bar and as tall as the screen between it and the player bar, so it scrolls on its own while the page scrolls the text. A column's header is its name (semibold) and a collapse button (the panel-close icon, mirrored in Arabic). The text keeps its 680px column, centered in what is left. *Since 2026-12-18 (the owner's request)* the columns sit against the window's edges at every width, so the text has all the room between them; until then the whole workspace was at most 1600px wide, centered.
- **Panel buttons** (2026-12-18, the owner's request): each says what it opens, in words as well as an icon: "Surahs" (the numbered-list icon) at the toolbar's start, "Reciters" (the sound-lines icon) at its end, on the same sides as their columns and drawers. The label sits beside the icon from 640px and under it (12px) on phones; below 388px (376px until the toolbar's Play joined, 2026-12-18) it is kept for screen readers only. An open panel's button is in `--accent`.
- **Collapsing:** each column collapses on its own; the toolbar's panel buttons (`aria-expanded`) bring it back. **Focus on the text** (the expand icon; `aria-pressed`, the shrink icon when on) collapses both, and pressed again brings both back. What was collapsed is saved with the reading settings and applied by the head script, so a collapsed column never shows for a moment. *Since 2026-12-18 (the owner's request)* the Reciters column starts collapsed, so the Mushaf opens clean; once a reader opens it, it stays open on their device until they close it. (Settings saved before that date kept it open for everyone who had changed any setting, so those are read as collapsed once.)
- **Below 1200px (phones and tablets):** no columns. The toolbar's panel buttons (`aria-haspopup="dialog"`) open the panel as a **drawer**: a modal `<dialog>` the full height of the screen, up to 352px wide (and 48px short of the screen's width), along the Surahs' start edge or the Reciters' end edge (in Arabic the Surahs come from the right), over `--ink` at 40%. It slides in over 200ms (`--ease-enter`; no movement with reduced motion). Its header is the panel's name and a close button; Escape, the close button or a press outside close it, and focus returns to the button that opened it. Focus starts on the close button, not the search, so the phone's keyboard doesn't cover the list. Picking a Surah closes the drawer.
- The panels' contents load after the page, and only when shown: never on a phone until a drawer opens. Meanwhile, skeleton lines.
- **Surahs panel:** at its top *Find by* (Surahs · Juz' · Hizb · Pages; a segmented control filling the panel's width, kept while the visit lasts), then one search field (40px) whose placeholder names what it finds ("Page number or Surah"), the live count, then the list. *Surahs:* the index's matching (`2:255` offers a link to the Ayah), *Revelation* (All · Makki · Madani), and the Surahs: number (`--ink-muted`, tabular) and the name (in Arabic the Quran face; in English the transliteration with the Arabic name at the end); the open Surah has `--accent-soft`, `--accent` text, semibold, and `aria-current="page"`, so it never depends on colour alone. Each row is at least 40px tall, with the number in a fixed column so the names line up (2026-12-18). The live count is read to screen readers but shown only while a search or filter narrows the list. *Juz'*, *Hizb* and *Pages* list where each division begins: its name ("Juz' 3", "Hizb 5"; a Hizb's second half is "½", indented, "Second half of Hizb 5" for screen readers; a page, its number), the Surah and Ayah it begins at, and its page ("p. 42", `--ink-muted`); Hizb and Pages under sticky `--accent` Juz' headings. The division the reader is at has the same marking with `aria-current="location"`. Every list keeps its marked row in view without moving the page. A division's link goes to the head of its page when it begins one, else to its first Ayah; in the open Surah it moves the reader there. (The arrangement by Juz' or Hizb stays on the Surah index.)
- **Reciters panel** (made minimal on 2026-12-18, the owner's request: no line that repeats what the controls already show): the Sheikh's name (semibold, in the interface language; it wraps rather than being cut) with a small icon link to the reciter's page at its end (the arrow-out icon, mirrored in Arabic; "Reciter's page" as its label and tooltip), the *Recording* choice when they have several recordings of this Surah (Murattal · Mujawwad …), and one muted line on how the chosen one is followed only when it isn't followed verse by verse. "Your reciter" names the section for screen readers. Under them, **Change reciter** (2026-12-18, the owner's request for a calmer panel): a full-width quiet button (14px, hairline border, a chevron that turns when open; `aria-expanded`) that opens the search and the Sheikhs in the panel, in place of Playback, which is hidden meanwhile (kept, so a range being chosen is still there after). Choosing a Sheikh closes the list again; focus goes to *Recording* when there is a choice to make, else back to the button. On the Surah index, where the panel has nothing else, the list is open from the start, and "Recited by … · Change" opens it at the search. Then, in a Surah, **Playback**: a two-option switch, *From here* · *Range*. *From here:* *Play to the end of* (Page · Juz' · Hizb · Half Hizb · Surah · Quran, in rows of three; the legend is for screen readers), one muted line on exactly what will play ("Page 554: From Al-Jumu'a, Ayah 9, to Al-Munaafiqoon, Ayah 4"; for the Quran, "From Al-Mulk, Ayah 1, to the end of the Quran"), a second line only when needed (the Surahs skipped, or which recording recites instead and why, as in the play chooser), and a small primary button "Play from Ayah 9" (in a drawer it closes the drawer). The start is the Ayah being recited here, else the first Ayah that begins below the toolbar. *Range (2026-12-15; one kind of division since 2026-12-18, the owner's request):* first **Division** (a select: Page · Juz' · Hizb · Half Hizb · Surah), then **From** and **To** in that division, three rows with their labels at the start. Pages, Juz' and Hizb are number fields (digits in either script; "Page, 1 to 604" as their description); half Hizb and Surahs are selects that name each one ("First half of Hizb 4", "112. Al-Ikhlaas"). A new division starts and ends on the one the reader is in. (Until 2026-12-18 each end had its own kind, as from page 2 to Juz' 3.) Then one muted line with the bounds and the count ("From Al-Baqara, Ayah 1, to Al-Baqara, Ayah 141 · 141 Ayahs"), and "Play this range". An end before the start or a number past the last replaces that line with the reason in `--danger`, marks the field `aria-invalid` (its border turns `--danger`) and disables the button. The range guide sits above the fields on a first visit; dismissed, focus goes to *Division*. The whole panel scrolls when taller than the column (laptops at 720px), and the Sheikh list keeps at least 288px. Picking a Sheikh confirms with a toast ("Now recited by …"); with several recordings, focus moves to the chosen one in *Recording*; in a drawer, a Sheikh with one recording closes it. *Until 2026-12-18* the panel also had "Your reciter" shown, a monogram, the following line in every case, "Every Surah you open plays with this recording." on the index, "Then on, Surah after Surah, to the end of the Quran.", the count of reciters ("Reciters with this Surah: 192") and the source line at its foot ("Recitations in Hafs an Asim, from mp3quran.net."; the source is credited on the About page, and the riwayah on the Reciters pages).

**Choosing a reciter** (2026-12-14, the owner's request; in the Reciters panel since the workspace)
- Reciters are people: a list never repeats a Sheikh once per recording, and a style is never stuck to a name ("Name · Mujawwad").
- **The Sheikhs** (`components/reciters/sheikh-list.tsx`, in the Reciters panel): the search field (the Reciters library's matching), then without a query **Featured reciters** and every Sheikh who recited the Surah, in sections by first letter, each heading in `--accent` and sticky while its section scrolls; with one, the matches in alphabetical order and a live count; none, the empty state with "Clear search". A row is an option of one listbox: the name in the interface language alone (it wraps rather than being cut; semibold when chosen); no monogram, so long names fit a column. (Until 2026-12-18, the owner's calmer panel, a Sheikh with several recordings also said "2 recordings" at the row's end; how many shows in *Recording* once chosen. The live count of matches is now for screen readers only.) The current Sheikh has `--accent-soft`, a check (20px, `--accent`) and `aria-selected`; rows are at least 40px tall (2026-12-18). One Tab stop; the arrows, Page Up/Down, Home, End and a first letter move the focus ring through the list, Enter or Space chooses (2026-12-15). (Until the workspace this list was a modal picker opened from the reading settings.)
- *Recording* (a segmented control under the Sheikh, only when they have more than one recording of this Surah; its legend is shown on the reciter's page and kept for screen readers in the panel since 2026-12-18): the styles as on the reciter's page ("Murattal", "Mujawwad", "Teaching (Muallim)", "Archival"; "Murattal (1)", "Murattal (2)" when a style repeats). Choosing a Sheikh selects the style listened to before, if they have it, else their recording best followed in this Surah.
- Under it one line says how the chosen recording is followed here when it isn't followed verse by verse ("…while it plays from the start; not after moving within it." / "Not followed verse by verse in this Surah: it plays without highlighting."). Until 2026-12-18 it was always shown ("Followed verse by verse." too), and the source ("Recitations in Hafs an Asim, from mp3quran.net.") was at the panel's foot.
- Sentences elsewhere name a recording by its Sheikh only ("Recited by Mohammed Siddiq Al-Minshawi"); the style is added, after a comma, only where two recordings of the same Sheikh must be told apart (the play chooser's "…so this selection plays with Mohammed Siddiq Al-Minshawi, Murattal.").

**Tafsir dialog** (Phase 4)
- A modal `<dialog>` (focus kept inside, Escape and the close button close it, focus returns to the Tafsir button; the page behind doesn't scroll). Header: "Tafsir al-Muyassar" and "Al-Mulk · Ayah 3", close button at the end. Body: the Ayah in the Quran face, a hairline, a small "Arabic" label, then the Tafsir in the Arabic UI face (`lang="ar" dir="rtl"`, 18px, loose leading), then the credit (King Fahd Complex, Al-Quran Cloud). Footer: previous and next Ayah. Loading shows skeleton lines; failure shows the error state with retry.
- Width up to 680px, height up to 85% of the screen, backdrop `--ink` at 40%.

**Toast** (Phase 4)
- A short confirmation ("Ayah 3 copied") in a pill (`--ink` on `--paper`) centered near the bottom for 4 seconds, inside a polite status region. Nothing to dismiss, no actions.
- *As built (Phase 7):* one region for the whole site, in the locale layout (`components/ui/toast.tsx`, `say(text)`), so a confirmation outlives the dialog or row that sent it and two never stack. It sits above the player bar and the section bar.

**Reciter row / tile**
- Name in Arabic and English, riwayah, and whether verse-by-verse following is available. Photo only if the owner provides one; otherwise a monogram (first letter of the Arabic name) on `--paper-sunken`. No stock imagery.
- *As built (Phase 6, simplified 2026-12-14):* the monogram is the letter in the Quran face, `--accent`, in a 44px circle (64px on a reciter's page; 36px for the chosen Sheikh in the Reciters panel until 2026-12-18, when the panel dropped it). A **row** (the library) is: monogram · the name in the interface language only, semibold (2026-12-15; before, the other language's name under it) · at the end, quietly, only "3 recordings" when there are several and "72 Surahs" when not all 114. Styles and following labels are not in the row: they belong to the Sheikh's page, where the recording is chosen. A **tile** (featured row) is the monogram and the name in the interface language in a `--paper-raised` card with a hairline border (`--accent` on hover). Every recording offered is in Hafs an Asim, so the riwayah is stated once per page, not per row.
- Following labels: "Followed verse by verse"; "Followed verse by verse from the start of a Surah" (VBR files); "Followed verse by verse in some Surahs" ("in 92 Surahs" on the reciter's page); "Not followed verse by verse".

**Reciters library** (`/reciters/`, Phase 6)
- Title and one line of introduction; **Featured reciters** (the owner's list, `content/featured.json`): tiles in four columns from 768px, two on phones (one below 360px); then the search field, styled like the Surah index's (placeholder "Name in Arabic or English", label "Find a reciter" for screen readers), matching names in Arabic without marks or letter variants, or in Latin letters with the usual spelling differences ("Alafasy", "Alafasi"), word by word, and mp3quran's own code; the live count ("220 reciters"); every reciter in sections by first letter, in the interface language's alphabetical order, each letter an `--accent` heading over a hairline.
- No match: the empty state with "Clear search", which returns focus to the field.

**Reciter page** (`/reciters/{code}/`, Phase 6)
- Reading column (680px). "All reciters" back link; a header with the large monogram, the name as the page title (interface language only, 2026-12-15) and "Hafs an Asim".
- *Recording* (a segmented control with its legend shown, only when the reciter has more than one recording): one option per style ("Murattal", "Mujawwad", "Teaching (Muallim)", "Selected", "Archival"; two recordings in the same style are numbered, "Murattal (1)"). It opens on the recording the reader already uses, if it is one of this reciter's, else the first.
- One line: coverage ("All 114 Surahs" or "73 Surahs") · following label. Then **Play all** (primary: queues every Surah of the recording in order and plays from the first) and **Open in the Quran** (secondary, the open-book icon; since the workspace, 2026-12-14: a link into the Quran with this recording chosen, replacing "Use in the reader"; it opens the Mushaf since 2026-12-15). When the shown recording is the reader's, the line "Your reciter in the Quran" with a check follows.
- **Surahs**: one row per Surah the recording covers: number, the name in the interface language (the Arabic name in the Quran face in Arabic, the transliteration in English; 2026-12-15), linking to the reader with this recording chosen, as a line under the heading says ("A Surah's name opens it in the Quran, recited in this recording."); Add to queue (icon) and Play (icon; the primary filled Pause while this Surah plays). The row being played has `--accent-soft` behind it and `aria-current`.
- *As built (Phase 7):* **Favorite** (secondary, a heart that fills when pressed, `aria-pressed`) at the end of the header; it wraps under the name on phones. Each Surah row also has **Add to a playlist** (the list-with-note icon) before Add to queue.

**Bookmark toggles** (Phase 7)
- A toggle button whose name never changes ("Bookmark", "Bookmark this Surah", "Bookmark this recitation", "Favorite") with `aria-pressed`; pressed, its icon becomes the bookmark with a check (the heart fills) in `--accent`. Each press confirms with a toast ("Saved to My Library", "Removed from My Library"). Where: each Ayah's actions (between Share link and Tafsir), the reader's listen row (the Surah, an icon after "Choose what to play"), a Sheikh's page (Favorite) and the full player's header (this Surah in this recording).
- The full player's queue heading has **Save as a playlist** (ghost, small).
- Every library control is hidden where the browser can't keep the library.

**Add to a playlist** (dialog, Phase 7)
- A modal `<dialog>` up to 448px wide: "Add to a playlist" (or "Save the queue as a playlist") and what is added ("Al-Faatiha · Mohammed Siddiq Al-Minshawi"), the close button. *Your playlists*: one button per playlist (the playlist icon, its name semibold, "3 items" under it); pressing one adds and closes. *New playlist*: a name field (80 characters at most) and **Create and add** (primary, disabled while the name is empty). A toast confirms ("Added to Morning").

**My Library** (`/library/`, Phase 7)
- Reading column (680px). Title and one sentence: everything is kept in this browser only, clearing site data removes it, a backup keeps it. While the library opens, skeleton lines; where the browser won't keep it, an information notice says so and nothing else is shown.
- **Continue listening**, with "Clear the history" (ghost) beside the heading: rows of the Surah (Arabic name in the Quran face, transliteration in English, linking to the reader), "Reciter · Stopped at 3:24" (or "Stopped at Ayah 5", "Finished") under it, **Continue** (primary) or **Play again** (secondary), and remove (X). A recording no longer offered shows "No longer offered" and no Play.
- **Playlists**: a *New playlist* field and **Create**; then a card per playlist (`--paper-raised`, hairline, 12px radius): name, "3 items", **Play** (primary), **Edit** (ghost, `aria-expanded`), delete (bin icon, asks first). Edit opens a rename field and the numbered items, each with move up, move down and remove. "1 item is no longer offered and won't play" when it applies.
- **Bookmarks**, by kind under small `--accent` headings: Ayahs ("Al-Mulk 67:3", a link to the Ayah), Surahs, Favorite reciters, Recitations (with Play). Each row has remove (X). Empty: "No bookmarks yet. Press the bookmark icon next to any Ayah." with "Open the Quran".
- **Backup**: one sentence (the history isn't included), **Save a backup** and **Load a backup** (secondary). The result stays on the page in a notice inside a status region: "Backup loaded. New bookmarks: 1. New or updated playlists: 0." or, in the error style, why a file was refused, always ending "Nothing was loaded."

**Video tile** (Dawah)
- 16:9 thumbnail (9:16 for Shorts), title (two lines max), Sheikh name. Duration only if the owner adds it (YouTube's free feed doesn't provide it). Playing loads the YouTube player in place of the thumbnail.

**Search dialog**
- Opened with `/` or Ctrl/Cmd+K. Results are grouped by Surahs, Ayahs, Reciters, Videos, with keyboard navigation.

**States** (every data-driven component has all four)
- Loading: quiet skeleton lines in `--paper-sunken`, no spinners on full pages.
- Empty: one sentence and one action ("No bookmarks yet. Tap the bookmark icon next to any Ayah.").
- Error: one sentence, retry button, no technical jargon.
- Offline: says what still works.

---

## 6. Iconography

- Lucide icons, 1.5px stroke, 20px default size (24px in the player).
- Icons always have a text label or an `aria-label`; icon-only buttons show a tooltip on hover/focus.

---

## 7. Motion

- Durations: 150ms (hover, toggles), 200ms (highlight move), 250ms (sheets and panels).
- Easing: `cubic-bezier(0.2, 0, 0, 1)` for entrances, `ease-in` for exits. No bounce or spring effects.
- Auto-scroll to the current Ayah is smooth, but instant when `prefers-reduced-motion` is set; all non-essential transitions are removed under that setting.

---

## 8. Right-to-left and left-to-right

Arabic is designed first, then English is checked as a real layout, not as a mirror.

- Layout, padding, margins, alignment, and directional icons (back, chevrons, breadcrumbs, "next page") follow the reading direction.
- **Media controls do not mirror.** Play, skip, and the seek bar keep their conventional left-to-right orientation in both languages, following common platform guidance (for example Material Design's bidirectionality guidelines) that media controls refer to playback direction, not reading direction. To be confirmed with Arabic-speaking testers in Phase 2.
- Mixed text (an English Surah name inside an Arabic sentence, or the reverse) is wrapped with `<bdi>` or `dir="auto"` so punctuation and numbers land in the right place.
- Arabic UI text is never letter-spaced or set in all caps styles; English uses sentence case throughout.
- Line lengths, font sizes and spacing are tuned separately per language where needed, through tokens such as `--body-size` set per `:lang()`.

---

## 9. Voice and copy

- Plain, warm, short. "Continue listening", not "Resume your journey".
- No exclamation marks in the interface.
- Respectful conventions: Arabic UI uses standard honorifics as the owner specifies; English uses "Allah" and established Surah transliterations from the data source.
- Every UI string exists in both languages before a feature ships.

---

## 10. Homepage composition

Four sections at most, in this order:

1. A one-line introduction and a Surah search/jump field.
2. **Continue listening**, only if there is history.
3. **Featured reciters**, one row, from `featured.json`. *As built (Phase 6):* the tiles of the Reciters library, with "All reciters" beside the heading.

*As built (Phase 7):* **Continue listening** shows the three latest Surahs of the history (the library's rows, without remove) with "My Library" beside the heading. It sits after the featured row rather than before it: it appears only after the page has loaded (from the browser's own database), and placed first it would push the page down for a returning visitor. Nothing is loaded for a visitor who has never played anything.
4. **From the Dawah library**, one row of featured videos.

Items such as "popular Surahs" or "recently added" go in only if the owner wants them, as one more row each, and only if they don't push the page past one scroll on desktop for returning visitors.

---

## 11. Wordmark

v1 uses a typographic wordmark: "صُحُف" in Amiri Quran (always, whatever Quran face the reader chose; `font-wordmark`) with "Suhuf" in IBM Plex Sans beneath or beside it, depending on the language. A drawn logo can come later; the wordmark is a placeholder only in the sense that it may be refined, not that it is unfinished.

---

## 12. Phase 2 deliverables

- ~~Tokens and fonts in code (`globals.css`, Tailwind theme).~~ Done 2026-12-13.
- ~~Automated contrast report for every token pair in both themes.~~ Done 2026-12-13 (§2).
- ~~A development-only `/design` route (excluded from production builds) showing every component in ar/en × light/dark, used for review.~~ Done 2026-12-13: `localhost:3000/ar/design/` and `/en/design/` under `pnpm dev`, with the primitives, Surah rows, the three Ayah display modes (live: switch modes, move the highlight with a stand-in for the player, stop it to see the one-Ayah fallback, on Al-Fatiha, Al-Mulk and Al-Ikhlas), the player bar and full player, and the four data states. Waiting for the owner's review.
- Screenshots of the reader and full player in all four combinations, for owner approval: at the exits of Phases 4 and 5, where those screens are built. The home page and `/design` can be reviewed now.
- Reciter tile and video tile: designed with their real data in Phases 6 and 8.
