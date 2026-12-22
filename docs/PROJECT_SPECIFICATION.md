# Suhuf — Project Specification

**Status:** Approved 2026-12-13; updated with Phase 1 findings and the owner's decisions at the end of Phase 1.
**Audience:** Owner (product), future contributors
**Last updated:** 2026-12-13

---

## 1. Vision

Suhuf (صُحُف, "pages") is a free, non-commercial, modern web platform for Quran recitations, Hadith with its explanation (added 2026-12-22, the owner's twenty-third pass, §4.12) and Islamic Dawah content. It is Arabic-first, English-complete, and designed to feel peaceful, distraction-free, and trustworthy. Visitors can browse all 114 Surahs, discover reciters, listen with a professional persistent player, follow the currently-recited Ayah, bookmark, build playlists, and watch curated Dawah videos without leaving the site.

Everyone is welcome — Muslims deepening their practice and non-Muslims exploring Islam alike.

---

## 2. Principles

1. **Free, forever.** The platform must run on free-tier infrastructure indefinitely. If a free resource vanishes, we must have a documented fallback or we remove the feature cleanly.
2. **Respect the text.** The Quran is bundled from Tanzil (CC BY 3.0) exactly as published. Never AI-translated, never "cleaned up". Translations come from verifiable sources with attribution. The same holds for Hadith (§4.12): text, grading and explanation are quoted from a named source, unchanged, and never generated or machine-translated.
3. **Local-first.** Bookmarks, playlists, listening history, and the player's state live in the browser (IndexedDB) — no mandatory account, no server. Accounts become optional later only if they're free to operate.
4. **Owner-curated Dawah.** The owner personally selects every Sheikh and every video. No automated channel ingestion.
5. **Honesty over polish.** Where a feature isn't reliably possible (e.g. a reciter has no timing data), the UI must say so and degrade gracefully, not fake it.
6. **Non-commercial.** No ads and no paid tiers. Besides being the intent, this is required by our sources: Al-Quran Cloud's terms allow streaming, embedding and downloading recitations "for personal and educational use", and translations "remain the copyright of their translators".

---

## 3. Users and journeys

### 3.1 Primary personas

- **The reciter-listener.** Opens the site daily to listen to a Surah from a favorite reciter while commuting or working. Wants: fast start, remembers last position, no interruptions.
- **The reader-student.** Reads a Surah in Arabic with English translation. Wants: beautiful typography, Tafsir on demand, bookmark verses, copy Ayahs with reference.
- **The Dawah viewer.** Watches curated lectures. Wants: clean embedded player, series/playlist, Sheikh page.
- **The explorer (non-Muslim or new Muslim).** Browses with English UI. Wants: a gentle landing page, clear entry points, no assumed knowledge.
- **The content owner.** Adds Sheikhs, videos, featured Surahs. Wants: editing a JSON file or CMS form — not touching UI code.

### 3.2 Core journeys (must all work end to end before launch)

1. Open site → pick a Surah → hear it play with the Ayah highlighted → navigate to a different page → player keeps playing.
2. Open site in Arabic → entire UI mirrors correctly in RTL → Quran text renders in a dedicated Mushaf face.
3. Bookmark an Ayah → close the tab → reopen → bookmark is still there.
4. Create a playlist of three Surahs from two reciters → press play → it advances through them.
5. Download an available Surah recitation for offline use → fly on a plane → play it from the installed PWA.
6. Open a Sheikh's page → watch a lecture embedded → go back → scroll position preserved.
7. Toggle dark/light theme and English/Arabic → all three combinations look designed, not auto-generated.
8. Search for a Hadith in Arabic or English → open it → read its text, narrator, source, grading and explanation → follow a link to the same Hadith on another site to verify it → go back to the same place in the results.

---

## 4. Functional requirements

### 4.1 Quran browser

- List of all 114 Surahs with: number, Arabic name (Uthmani), English transliteration, English meaning, revelation place (Makki/Madani), Ayah count, Juz' range.
- Search by number, Arabic name, or transliteration (diacritic-insensitive).
- Grid and list views; last view persisted.
- Group by Juz' toggle.
- *As built (Phase 4):* search also matches the meaning, common Latin spellings ("baqarah", "yasin"), Eastern Arabic digits, and references such as `2:255`, which offer a link straight to that Ayah; a Makki/Madani filter; the grouped view links each Juz' to the Ayah where it begins. View and grouping are remembered on the device (design system §5).
- *Added 2026-12-13 (owner):* a calmer layout (one search field, one row of controls) and grouping by Hizb alongside Juz', from Tanzil's metadata (architecture §3). Each Surah row keeps every field listed above.
- *In the Quran workspace (owner, 2026-12-14; §4.2):* the index is a workspace page, with the Reciters panel beside it and a line saying who will recite ("Recited by … · Change"; since the owner's ninth pass, 2026-12-20, it opens the reciter choice in a card under it, §4.3). Since 2026-12-15 it is at `/quran/surahs/` (linked from the home page and from the foot of the Surahs panel): the Quran tab opens the Mushaf itself (§4.2). While reading, the Surahs panel has one search over four lists (owner, 2026-12-14): the **Surahs** (Makki/Madani filter, the open Surah marked), and where each **Juz'**, each **Hizb** and its second half, and each of the 604 **pages** begins, from Tanzil's metadata, with the division the reader is at marked. A number finds that division, a reference such as 2:255 the one it is in, a Surah's name every division with Ayahs of it. Choosing one moves the reader there (or opens its Surah). The index page keeps its own arrangement (in order, by Juz', by Hizb). Choosing a Surah opens the Mushaf at it; choosing a Juz', Hizb or page moves within the Mushaf already open, without leaving it.
- *One language per interface (owner, 2026-12-15):* Surah names, Sheikh names and every other label are shown in the interface's language only (English names in English, Arabic names in Arabic), never both side by side. Two languages appear together only where they belong: the Quran text with its translation, translators credited by name, the wordmark, the language switch (each language named in itself), and, since the owner's eighth pass (2026-12-20), the Surah names in English where each Surah begins and in the Surahs panel: the English name, then " – " and the Arabic name in Thuluth calligraphy ("Aal-i-Imraan – آل عمران"). The Arabic there is calligraphy, not a second label: hidden from screen readers, so the name is read once, in English (design system §3.1). *Since the owner's ninth pass (2026-12-20)* the Arabic where each Surah begins is the King Fahd Complex's own Surah-title calligraphy from the Madinah Mushaf ("سورة آل عمران", copied unchanged; §4.2), still after the English name and still hidden from screen readers. *Since the tenth pass (2026-12-20)* the Surahs panel shows that same calligraphy in each Surah's row, compact (after the English name in English, alone in Arabic), the row named in text for screen readers.

### 4.2 Quran reading view (per Surah)

- *The Quran workspace (owner, 2026-12-14):* reading and listening happen in one place, `/quran`, laid out in three parts: the **Surahs** panel, the **text**, the **Reciters** panel (§4.3). From 1440px wide (1200px until 2026-12-18) the panels are columns beside the text; each collapses and expands on its own, and "Focus on the text" collapses both (pressed again, both return). What the reader collapsed is remembered on the device and applied before the first paint. *Since 2026-12-18 (owner):* the Reciters panel starts collapsed, so the Mushaf opens clean and uncluttered; once a reader opens it, it stays open for them. Both columns are wider on desktop so their controls and names have room (320px and 368px; widened twice on 2026-12-18), while the text keeps its 680px. *Centre-locked (owner, 2026-12-18):* the Mushaf stays at the middle of the window and never shifts when a panel opens or closes: the columns sit in equal margins on either side of it, and below 1440px, where both no longer fit, the panels slide over the text as drawers with a light dim behind them. Below 1440px (phones, tablets and laptops) the panels are drawers over the text, opened from compact buttons at either end of the reading toolbar, the Surahs from the start edge and the Reciters from the end edge, so the text keeps the full width. The panels stay in place while the reader moves between Surahs.
  - *One panel (owner, 2026-12-20, ninth pass):* the owner asked to try the reciter choice inside the floating player's expanded controls and, if it proved calmer and simpler, to drop the Reciters panel. It did: the workspace is the **Surahs** panel and the **text**, the reciter is chosen in the player bar (§4.3), and the Reciters column, its drawer, its toolbar button and "Focus on the text" are gone. The text stays centred in the window.
  - *At the window's edges (owner, 2026-12-21, thirteenth pass: tighter reading focus):* from 900px wide the Surahs no longer open from the reading toolbar: a small handle at the window's start edge (the left in English, the right in Arabic) opens them, sliding the panel out over the text's margin, the text staying where it is. A resting mouse opens it and leaving folds it; keyboard focus opens it; a press keeps it open until pressed again, a press elsewhere, Escape or a Surah picked. From 1440px a press keeps the panel as the column beside the text, remembered, as before. Below 900px, the toolbar's Surahs button and the drawer, as before.
- *Always within reach (owner, 2026-12-18):* the site's top bar stays at the top of the screen while the Mushaf scrolls, with the reading toolbar pinned under it, so navigation and the reading controls are never more than a glance away; a jump to an Ayah never lands behind them. The bar stays minimal: the wordmark, the section links, then the language and theme switches. (The volume sat at its end for a few hours on 2026-12-18; the owner moved it down into the player bar, §4.4.) From 1440px the two panels sit against the window's left and right edges, the text centered between them. The toolbar's panel buttons say what they open in words beside their icons ("Surahs", "Reciters"; under the icon on phones), each on the side its panel opens from. (Since the ninth pass, "Surahs" alone.) *One bar at a time (owner, 2026-12-20, eleventh pass):* the top bar steps aside (slides up and fades) while the reader scrolls down, so the reading toolbar is alone at the top instead of a second bar under it, and comes back as soon as they scroll up, near the top of the page, or when the keyboard reaches it. The reading toolbar stays pinned throughout, moving up into the top bar's place.
- *One Mushaf (owner, 2026-12-15):* the Quran tab (`/quran`) opens the whole Mushaf at page 1, in Mushaf flow. `/quran/{surah}/` is the same Mushaf opened at that Surah's title. The reader scrolls through all 604 pages as one text; to stay fast on phones, only about 16 pages are in the page at once, the next ones loaded as the reader nears them (10 pages a file) and the far ones dropped, without moving what is on screen. A jump far away (a division in the Surahs panel, a link) starts again there. Each Surah begins with its title (in the interface's language) and its own Listen, Add to queue and Bookmark. Addresses: `#page-42`, `#surah-18`, `#ayah-2-255`, and `#ayah-255` within a Surah's route (shared links keep that form). A reload returns to the Ayah being read. In Mushaf flow the place is set while the page loads, so nothing moves under a first tap on a slow phone.
- *Mushaf pages (owner, 2026-12-14):* the text is marked page by page as in the Madina Mushaf (604 pages; where each begins is Tanzil's metadata, never estimated). "Ayah per line" puts a heading where each page begins (its number, Juz' and Hizb); "Mushaf flow" sets each page as a sheet, its number at its foot (*since the owner's fifth pass, 2026-12-18: no sheet and no frame; the text sits on the page's own background, each page under a quiet line with its number, Juz' and Hizb, one thin line between a page and the next*); "One Ayah" names the page beside the Ayah's number. The Surah's header gives its pages ("Pages 2–49"). A page shared by several Surahs is shown whole, each Surah's title where it begins (page 602 holds three); an address with `#page-42` opens at that page. (Until 2026-12-15 each Surah was read on its own, a shared page linking to the rest.) Only where pages begin follows the printed Mushaf: lines are set by the reader's typeface and screen, not the printed page's 15 lines. *Since the owner's twelfth pass (2026-12-21) the pages begin where today's printed Madinah Mushaf begins them (25 differ from Tanzil's page metadata, an earlier printing), and Mushaf flow shows the printed page's own 15 lines wherever there is room (below).* When a recitation goes on into the next Surah (to the end of a Juz', of the Quran…), a reader following it is taken to that Surah; not after scrolling away by hand, and not with reduced motion.

- Full Arabic Uthmani text with full diacritics from Tanzil.
- Selectable translation, switchable from a menu, with the translator credited by name under the text. Default: Saheeh International (owner decision).
- Optional Tafsir panel, from well-known, verifiable sources only, once free access and licensing are confirmed. **Tafsir is never generated.** Phase 1 found:
  - **Tafsir al-Muyassar** (Arabic, King Fahd Complex): available through Al-Quran Cloud. The only Tafsir in v1 (approved 2026-12-13), shown in both languages and labeled as Arabic.
  - **Tafsir Ibn Kathir** and any **English Tafsir**: no verified free source without registration. The likely route is the Quran Foundation API, which needs an approved developer account and a licensing check before we may show the text. Left out of v1 (approved 2026-12-13); to be revisited.
  - If no confirmed source covers a Surah, the panel is hidden for it.
- Three display modes, switchable at any time without losing the place (owner request, 2026-12-13; details in design system §5):
  - **Ayah per line**: each Ayah on its own line with its translation under it.
  - **Mushaf flow** (the default since 2026-12-15; before, Ayah per line): the Ayahs run on one after another as in a Mushaf, with the end-of-Ayah sign and number between them. Arabic only; a note points to the other modes for the translation.
  - *Lines like a printed Mushaf (owner, 2026-12-20, eleventh pass):* the lines start at the right and run naturally to the left, and are filled the way the printed Madinah Mushaf fills them, not by the browser's justification, which opens wide gaps between words: first a few letters are drawn lengthened (the long forms the Quran font itself provides; the text is unchanged, only how it is drawn), then the spaces widen a little, never more than a quarter of the text size. A line that can't be filled within that stays a little short at its end. (The owner's reference PDF wasn't available to this session; the Madinah Mushaf's own conventions were followed.)
  - *The printed Mushaf's own lines (owner, 2026-12-21, twelfth pass, with the Madinah Mushaf PDF and a Quran.com screenshot as references):* where there is room, Mushaf flow shows each page as printed: its 15 lines, each beginning with the word the print begins it with. Each page's text is scaled a little so that its lines fill the line's width; then lengthened letters and a little in the gaps fill each line, never more than 0.4em to a gap, so no line gapes. The few lines that can't be filled within that (about one in twenty) are centred, as a Surah's short last line is in print. In the Mushaf's own face only; phones, narrow windows, a large text size and the other two faces reflow the text as before. The text is Tanzil's, unchanged: only where lines break comes from the print (a source the owner approved).
  - *The opening pages (owner, 2026-12-21, fourteenth pass, with the printed Mushaf's illuminated Al-Fatiha and opening of Al-Baqara as references):* in Mushaf flow, pages 1 and 2 stand in a frame of their own, a quiet homage rather than the print's full-page art: a thin double gold rule with a muted teal band between its lines, an arabesque in each corner, small finials at the middle of each side and a closing flourish under the text, in the theme's own gold for light and dark. The Surah's title and its text sit inside it, as printed; the text keeps its place, its size and its printed lines, and the highlight of the Ayah being recited is unchanged. On phones the frame follows the page's edges.
  - *Every page framed, the opening pages crowned (owner, 2026-12-21, fifteenth pass):* every page of Mushaf flow now stands in a quiet frame of its own, a thin double line in the theme's gold, in place of the line between pages; pages 1 and 2 keep their richer opening frame, and inside it the Bismillah and the text sit in a circular medallion, after the round panels of the printed opening pages. The circle is drawn around the printed lines and never cuts into the text or the highlight of the Ayah being recited. Where the printed lines don't hold (phones, a large text size, the other faces) the circle is left out and the text reflows inside the frame.
  - *Two facing pages (owner, 2026-12-21, fifteenth pass):* a switch in the reading toolbar, *Two facing pages* (off by default, remembered), shows Mushaf flow as an open Mushaf on wide screens (1280px and up): the odd page on the right and the next page on the left, in Arabic and in English, the text sized to fit both on screen. A Surah that begins on a left-hand page shows the page before it beside it, as a printed Mushaf would. On narrower windows, and in the other modes, the switch is hidden and the pages are shown one at a time. *Odd on the right in English too (owner, 2026-12-22): confirmed, as a printed Mushaf.*
  - **One Ayah**: only the Ayah being recited, larger, with its translation directly under it, centred in the reading area with no highlight behind it (it is the only Ayah on screen; 2026-12-15). *Long Ayahs whole on screen (owner, 2026-12-22, sixteenth pass):* a long Ayah gets more width than the reading column on wide screens and is set a little smaller, just enough to fit whole without a scrollbar (never below a readable floor: 20px for the Arabic, 14px for the translation); Al-Baqara 282 fits on a laptop. Where even that can't hold it (short windows, phones, a long translation) it scrolls inside its area with no scrollbar drawn, its edge fading where more lies beyond; nothing around it moves. When nothing is playing it shows the reader's place (the last Ayah played or opened, else Ayah 1), says that nothing is playing, and offers previous/next buttons to step through by hand. *Arrow keys (owner, 2026-12-18):* the Left and Right arrow keys step like those buttons, in the direction their arrows point (Right is the next Ayah in English, Left in Arabic). They never take the arrows from a field, a list, a slider or the display switch while it has focus, nor with a modifier key or a dialog open. *While a recitation plays (owner, 2026-12-18):* stepping never fights the recitation. Where the recording can go straight to that Ayah, the recitation moves there with the view; where it can't, it pauses, says so, and the view steps on by itself until playing starts again (or "Return to the current Ayah").
  - *A steady toolbar (owner, 2026-12-18):* changing the display mode moves nothing else in the reading toolbar: the controls keep their size and place in every mode.
  - *A quiet, settings-first toolbar (owner, 2026-12-22, sixteenth pass):* at rest the reading toolbar shows only **Reading settings** and the switches that belong to the mode shown: in Mushaf flow, *Two facing pages*; in Ayah per line, *Show the translation* and *Focus on the current Ayah*; in One Ayah, *Show the translation*. Everything else, the choice between Mushaf flow, Ayah per line and One Ayah included, is in the reading settings, first. A mode picked with the mouse or a tap closes the settings at once; chosen with the arrow keys, they stay open. The settings button stays in its place in every mode (on phones the Surahs button stays at the start).
  - *A notch, and settings that float (owner, 2026-12-22, seventeenth pass):* the toolbar is no longer a bar across the page but a small floating notch at the top of the text, icons only, centred (on phones with the Surahs button in it). **Reading settings** open as a smaller card with soft corners that floats over the text, so the text never moves while it is open; a press outside it, Escape or leaving it with Tab closes it. The notch is as wide as the buttons the mode needs, so the settings button may shift a little between modes.
  - *A calm turn in One Ayah (owner, 2026-12-22, seventeenth to nineteenth passes):* moving to another Ayah crossfades the Ayah alone, briefly, with a gentle drift in the direction of travel; nothing around it moves, and with reduced motion the Ayah is simply replaced.
  - *One Ayah's locked frame (owner, 2026-12-22, eighteenth pass):* the header, the notch, the position line, the Ayah's actions and the step buttons stay exactly where they are, whether the Ayah changes by a button, a key or the recitation, or the page is scrolled: Tanzil's credit and the footer then rise over them, and the next step puts the frame back whole.
  - *Calmer highlight and scrolling (owner, 2026-12-22, sixteenth pass):* the Ayah being recited is marked more cleanly: in Ayah per line a soft card with rounded corners and a thin gold line at its right, where the Arabic begins (in English too); in Mushaf flow a soft stroke behind each line of its words, rounded at the ends, the lines' strokes standing apart rather than merging into one block, which also keeps it inside the opening pages' circle. While following a recitation, the page glides to the recited Ayah, starting and stopping gently (about a second), and never overshoots; with reduced motion it doesn't move by itself. Scrollbars across the site are thin and drawn in the theme's own quiet ink, in light and dark.
  - *A focused reading (owner, 2026-12-21, thirteenth pass):* in Ayah per line, a thin, quiet rule at the right separates the Ayahs, much lighter than the line between pages; and a switch in the reading toolbar, *Focus on the current Ayah* (off by default, remembered), softly blurs and dims the Ayahs around the one being recited (or, when nothing is followed, the one in the middle of the screen), so the eye stays on one; a mouse resting on another Ayah, or focus in it, brings it back. Visual only: nothing leaves the page or the screen reader. In One Ayah the view is locked to the window's height, so moving between a short Ayah and a long one never moves the position line, the buttons or the player: only the Ayah changes, and one too long for the screen scrolls inside its own area.
  - The chosen mode is remembered on the device (preferences store).
  - *Translation switch (owner, 2026-12-15):* in Ayah per line and One Ayah, a button in the reading toolbar shows or hides the translation, keeping the layout; the choice is remembered. Hiding it keeps the chosen translation for next time. Mushaf flow has no switch (it is Arabic only).
  - *Short guides (owner, 2026-12-15):* a first-time reader sees one line on how the Mushaf reads (the display modes, the pages) and, in the Reciters panel, one on choosing a range (until the range moved to the player, 2026-12-18). Each closes with its button and stays closed on that device.
- Per-Ayah actions: play from here, copy (with reference), share link (deep-link to Ayah), bookmark, open Tafsir.
  - *As built (Phase 4, completed in Phase 7):* play from here (where the recording can find an Ayah), copy, share link, bookmark and Tafsir, in that order. The bookmark is a toggle (pressed when the Ayah is saved) and is left out where the browser can't keep the library. Copy puts the Ayah exactly as shown, then the translation with its translator's name when one is shown, then the reference ("Al-Mulk 67:3" / "سورة الملك، الآية ٣"), each on its own line.
  - *No "play from here" (owner, 2026-12-18, sixth pass):* it felt limiting next to playing across any stretch of the Mushaf, so playing starts from the player's range (§4.4), which starts where the reader is. The Ayah actions are copy, share link, bookmark and Tafsir.
- **Select, highlight, play (owner, 2026-12-22, twenty-first pass):** selecting any of the text shows a small menu for the whole Ayahs it touches: four highlight colours, remove the highlight, "Play this Ayah" (or "these Ayahs") with the reciter chosen, and share. Highlights are kept on this device, show in the three display modes, and can be changed or removed by pressing the Ayah; an Ayah's own Highlight button opens the same menu for the keyboard and touch. The text is never touched.
- **Share as text, photo or video (owner, 2026-12-22, twenty-first pass):** for an Ayah or a range within a Surah. *Text:* ﴿…﴾ [Al-Baqara: 8], in the Mushaf's Uthmani spelling, exactly as published by Tanzil, and in no other (the owner's decision, twenty-second pass: Tanzil's simplified text is not added for now). *Photo:* a card with the Surah's ornate banner and the Ayahs centred in the Mushaf's face, wide, square or story, light or dark, with Suhuf's mark if wanted. *Video:* the same card following the chosen reciter's recitation (up to 3 minutes), made in the browser, which says beforehand what it can't do (architecture §6a). Every picture and video names the text's source.
- Smooth scroll to Ayah when navigating via deep link or Ayah number input.
  - *As built (Phase 4):* an Ayah's link is `/{ar|en}/quran/{surah}/#ayah-{n}` (for example `/en/quran/2/#ayah-255`). Opening it lands on the Ayah in every display mode, and the reader keeps it there while the translation loads. "Go to Ayah" in the reading settings scrolls smoothly (instantly with reduced motion). Stepping in the one-Ayah mode and "Go to Ayah" update the link, so a reload opens at the same Ayah.
- Reading settings, remembered on the device: reciter, translation (any of the 117 offered, or none), Quran typeface (DigitalKhatt New Madina by default since 2026-12-18, for the Madina Mushaf's look; Scheherazade New, the default until then; or Amiri Quran), Quran text size (20–44 px), display mode. Since the workspace (2026-12-14) the reciter is chosen in the Reciters panel; the settings button keeps the translation, typeface, size and "Go to Ayah".
- Bismillah handled per convention (shown as heading, not counted as Ayah 1 except for Surah 1).

### 4.3 Reciter library

- Browse all reciters from `mp3quran.net` and `EveryAyah`, de-duplicated and normalized.
- Reciter card: name (Arabic + transliteration), riwayah (e.g. Hafs an Asim), short bio (optional, owner-written), avatar (optional).
- *Photos (owner, 2026-12-22, seventeenth to twentieth passes):* the owner's own photos, one for each reciter they choose, put by hand in a folder of the project under the reciter's code or English name; no photo is fetched from the web. Every readable one is used, low-resolution ones too (163 of 220 reciters), and no two reciters share a picture. A reciter without one keeps the monogram, never a placeholder picture. What the owner should settle before launch is in the architecture doc (§3). Shown wherever the reciter is listed or chosen, and behind the floating player, large but faint, fading into it, with every word over it still easy to read.
- Reciter page: available Surahs list, play/queue actions, favorite button.
- Alphabetical browse + search.
- "Featured reciters" row on the homepage — manually ordered in content JSON.
- *As built (Phase 6):* `/reciters/` lists the 220 reciters whose recordings are offered (all of mp3quran's in Hafs an Asim; the 8 matched EveryAyah folders are used inside those recordings), with the featured row, search by name in Arabic or Latin letters, and sections by first letter. Each reciter has a page: their recordings (a switch when there are several), how each can be followed verse by verse, Play all, "Use in the reader", and every Surah the recording covers with Play, Add to queue and a link to read it ("Use in the reader" became "Open in the Quran" with the workspace, below). The featured list in `content/featured.json` is a proposal for the owner (architecture §15). **Not yet:** bios and avatars (none written by the owner yet; the monogram stands in) and reciters found only on EveryAyah (architecture §15).
- *Sheikh first, then recording (owner's request, 2026-12-14):* reciters are always listed as people, never one entry per recording with a style stuck to the name ("Name · Mujawwad"). The library's rows show the name (in the interface's language since 2026-12-15) and only how many recordings the Sheikh has (and how many Surahs, when fewer than 114); styles and how each recording is followed are on the Sheikh's page. In the reader, "Change reciter" opens a picker of the Sheikhs who recited the Surah (search, the featured Sheikhs, then sections by first letter); once a Sheikh is chosen, the settings offer a choice between their recordings (Murattal, Mujawwad, Teaching…, numbered when a style repeats) and say how the chosen one can be followed in this Surah. Choosing a Sheikh keeps the style listened to before when they have it, else the recording best followed. The favorite button (a heart, Phase 7) is on each Sheikh's page.
- *In the Quran workspace (owner, 2026-12-14):* the Sheikh is chosen in the workspace's Reciters panel (a column beside the text, or a drawer on phones), not in a dialog from the settings. At its top, the reader's Sheikh by name, the choice between their recordings of this Surah (when there are several: Murattal, Mujawwad …), and a link to the Sheikh's page; one line on how the chosen recording is followed only when it isn't followed verse by verse (owner, 2026-12-18: the panel is kept to what is needed to choose, with no line that repeats what the controls show); below, every Sheikh by name, with search, the featured Sheikhs, then sections by first letter, each by name alone. *Since 2026-12-18 (owner: a calmer panel)* that list waits behind a "Change reciter" button under the reciter, and closes again once a Sheikh is chosen; on the Surah index it is open. "Recited by … · Change" on the Surah index opens it at the search. (It was also under each Surah's title until 2026-12-15; in one scrolling Mushaf it was reachable only at the top, and the panel and the player bar already say who recites.)
- *All reciters in the bar's list (owner, 2026-12-20, tenth pass; since the eleventh pass with the featured reciters after the chosen one, below):* "Change reciter" lists every Sheikh, not only those with the Surah being read and with no featured group: the Sheikh chosen now is pinned first ("Selected"), then all 220 by letter, in the same scrolling list. One without the Surah says so under their name; chosen anyway, they become the reader's reciter for every Surah they have, and the player says who recites this one instead ("… has no recording of Surah Al-Baqara, so Mishary Alafasi recites it here.").
- *In the player bar (owner, 2026-12-20, ninth pass):* the choice moved, unchanged, from the Reciters panel into the floating player's expanded controls, above the range, where the reader already sets what plays: "Your reciter", the Sheikh's name and page link, the choice of recording, the following line when needed, and "Change reciter" with the search and every Sheikh. It works with a mouse resting on the bar, from the keyboard (Tab into the bar, the list's own keys, Escape to fold it) and by tapping the bar's title on a phone, where the search isn't focused so the keyboard doesn't cover the list. On the Surah index, "Recited by … · Change" opens the same choice in a card under it, the list open.
- *A dropdown, not a button (owner, 2026-12-20, eleventh pass):* in the player bar, "Change reciter" is gone: the current Sheikh's name is itself a dropdown, and opening it shows the search and a scrolling list of every Sheikh, the chosen one first, then the owner's featured reciters, then the rest by letter. A press outside it or Escape closes it. The folded bar shows the reciter's name under the Surah's (the one playing, or before anything plays the one who will). The Reciters panel is gone (§4.2). The Sheikh's page still hands its recording over with "Open in the Quran".
- *Keyboard and screen readers (owner, 2026-12-15):* the list of Sheikhs is one list with one Tab stop: the arrow keys, Page Up/Down, Home and End move through it, typing a letter goes to the next name that begins with it, Enter or Space chooses. Groups (featured, by letter) are named for screen readers. Changes the listener makes in Playback are announced; nothing is announced on its own. In a drawer, a Sheikh with one recording closes it; with several, the drawer stays at the choice of recording.
- *How `/reciters` connects:* the Reciters section is where Sheikhs are browsed and met: their page lists every recording, how it is followed, Play all, every Surah with Play, Add to queue and Add to a playlist, and the Favorite button. It leads into the workspace rather than repeating it: "Open in the Quran" opens the Mushaf with that recording chosen, and each Surah's name opens that Surah with it. The workspace's panel links back to the Sheikh's page. There is one way to choose who recites, the Reciters panel (the player bar's reciter section since the ninth pass); the Sheikh's page only hands its recording over.

### 4.4 Audio player (persistent)

- Play / pause.
- Previous / next Ayah (per-Ayah recordings, or full-Surah recordings with published timings; hidden otherwise).
- Previous / next Surah (within a playlist or reciter).
- Seek bar with buffering indicator.
- Volume (+ mute) and remember.
- Playback speed: 0.5× / 0.75× / 1× / 1.25× / 1.5× / 2×.
- Repeat modes: off / repeat Ayah / repeat Surah / repeat playlist. *Since the owner's tenth pass (2026-12-20): Repeat range and Repeat verse, 1–9 or ∞ (below).*
- Auto-advance to next Surah (toggleable). *As built: "When the queue ends: stop / play what follows" (below). Removed in the tenth pass: at the queue's end playback stops, and Next Surah plays what follows.*
- Queue viewer + reorder.
- Media Session API integration (OS media keys, lockscreen controls).
- Player stays mounted across route changes.
- Persists state (track, position, volume, speed, repeat; since the tenth pass the two repeat counts) to localStorage every few seconds.
- *A floating player (owner, 2026-12-18):* the docked player is a pill floating just above the bottom of the screen, centered over the text (between the workspace's open columns) and no wider than a Mushaf page, rather than a strip across the whole width; while a recitation plays it quiets into a small capsule.
- *Along the edge (owner, 2026-12-21, thirteenth pass):* from 900px wide the floating player no longer sits under the text: it is a slim rail along the window's end edge (the right in English, the left in Arabic), at mid-height, with its button, play/pause inside a ring that shows the progress, and next Surah, so it never interrupts the reading column. It expands by the same rules (a resting mouse, keyboard focus, a press; Escape or a press elsewhere folds it), its controls opening beside it, over the page, with the title, who recites and the volume at their top. Below 900px it stays the pill.
- *Controls in the bar itself (owner, 2026-12-18, fifth pass, after looking at Quran.com):* no side panel or bottom sheet opens from the player any more. Resting the mouse on the floating bar, moving keyboard focus into it or pressing its title (a tap on a phone) expands it upward, in place, to show the rest of the controls: the seek bar, previous/next Ayah and Surah, speed, repeat, the queue, "Choose what to play" (the range since 2026-12-18), bookmark, stop, "When the queue ends" and how the recitation is followed. The bar's own row (title, volume, play/pause, next) never moves; Escape, moving the mouse away (after a mouse opened it) or a press elsewhere (after a press opened it) folds it back. Folded, those controls can't be reached by Tab or a screen reader.
- *Calm while playing (owner, 2026-12-18):* the docked player bar holds the volume (mute and a slider, from 900px, where a page can set the volume). A few seconds after a recitation starts, the bar quiets into a minimal strip: the Surah's name, muted, and the pause button, its other controls faded out but in place. Hovering, tapping or moving keyboard focus into it brings them all back at once; pausing ends the quiet state. The bar keeps its height, so the page never moves.
- *An illuminated Surah header (owner, 2026-12-20, ninth pass, after three references from printed Mushafs):* each Surah begins with a horizontal ornamental banner: its title in the Madinah Mushaf's Thuluth calligraphy, centred in a cartouche, between two matching floral end-pieces, drawn in hairline gilt over a lightly tinted field in the site's colours, calm in light and dark, scaling from 320px phones to desktop. Drawn in CSS and small vector masks, no picture files; only the 114 titles are vector files, each loaded when its Surah is shown (design system §3.1, §5). *Tenth pass (2026-12-20):* the Surahs panel's rows show the same titles, compact, each fetched only as its row nears the panel's visible part; and the end-of-Ayah medallion (۝ and its number) is a little smaller and in muted ink, so it marks each Ayah's place without competing with the words.
- *Quiet Surah headings (owner, 2026-12-18):* each Surah's title in the Mushaf is only its name, meaning, Makki or Madani and Ayah count, with a small bookmark button; the "Listen" and "Add to queue" row under it is gone. Playing starts from the reading toolbar's Play (below), the Reciters panel ("Play from Ayah 1"), an Ayah's own play button (Ayah per line, One Ayah), or a reciter's page, which also queues Surahs.
- *Play in the toolbar (owner, 2026-12-18; removed by the owner on 2026-12-20, eleventh pass: the floating player bar is the one place to play, from the Ayah the range starts at):* a small Play button beside "Reciters" in the reading toolbar starts the recitation in one press, from where the reader is, in their recording and to the end of their "Play to the end of" choice; its name says from where ("Play from Al-Mulk, Ayah 5"). *Since the sixth pass* it plays the player's range (below) and its name says both ends ("Play from Al-Mulk, Ayah 1, to Al-Mulk, Ayah 30"). While a recitation plays it pauses it; paused, it resumes when the Ayah it stopped at is still on screen, and otherwise plays from where the reader now is. It is there in every display mode and on every screen, down to 320px.
- *Going elsewhere while listening (2026-12-18):* opening another Surah, a division or an Ayah link while a recitation plays or is paused takes the reader there; the page stops following the recitation (as after "Go to Ayah") and offers "Return to the current Ayah". Before, it was pulled back to the recited Ayah.
- *As built (Phase 5, 2026-12-13):* the queue holds Surahs, each with its recording; "Listen" replaces the queue, "Add to queue" appends. Previous/next Surah move within the queue, then to the adjacent Surah of the same recording (auto-advance does the same at the end of a Surah). Repeat modes are off / this Ayah / this Surah / the queue: until playlists arrive (Phase 7), the queue is the playlist. Volume, mute, speed, repeat and auto-advance are remembered with the session, saved every 5 s while playing and on pause or leaving the page; after a reload the player shows the saved Surah paused at its place and nothing plays by itself. Media Session: title (Surah), artist (reciter), album (Suhuf) in the interface language; play, pause, previous/next track (Surah), seek, stop; position state. **Not yet:** download (Phase 10); locked-screen behavior on real phones (needs the owner's phones).
- *Ranges and scope (owner, 2026-12-13; architecture §6; replaced on 2026-12-18 by the range below):* "Choose what to play", in the full player (in the reader too until 2026-12-15), plays this Surah, Ayahs from one to another, a page of the Madina Mushaf, a Juz', a Hizb, half a Hizb or a quarter of a Hizb, with Tanzil's boundaries; a selection that spans Surahs is queued one item per Surah, Bismillah included where a Surah begins. It plays only what the recording can play exactly: a recording without timings plays whole Surahs only, a VBR recording only ranges that start at Ayah 1; otherwise the chooser names the part it can't play and uses another recording, saying which. "When it ends": stop (the default), repeat it, or play what follows in the Mushaf with the same recording (stopping, with a notice, where that recording can't). The full player's "When the queue ends" (stop / play what follows) replaces the auto-advance checkbox, and repeat "this Surah" becomes "this selection" for a range. The seek bar covers only the range.
- *Play to the end of… (owner, 2026-12-14; replaced on 2026-12-18 by the range below):* the Reciters panel's "Playback" plays from where the reader is (the Ayah being recited in this Surah, else the first Ayah that begins below the toolbar) to the end of the **page**, **Juz'**, **Hizb**, **half Hizb** or **Surah** it is in, or of the **Quran**, going on Surah after Surah. The choice is remembered and is also what each Ayah's "Play from here" plays; the default, the Quran, is how playback went before. The panel says exactly what will play ("Page 554: From Al-Jumu'a, Ayah 9, to Al-Munaafiqoon, Ayah 4"; for the Quran, "From Al-Mulk, Ayah 1, to the end of the Quran"), with the same rules as "Choose what to play": a recording that can't stop or start there exactly is replaced, by name, by one that can, and on to the end of the Quran the Surahs a recording doesn't have are skipped, with their count said. The listen button still plays the whole Surah; "Choose what to play" still plays any division by its number. The choice applies when Play is pressed: one already playing keeps its end.
- *A range of the listener's choosing (owner, 2026-12-15; replaced on 2026-12-18 by the range below):* Playback also offers a range ("Range", beside "From here"; "A range" and "On from here" until 2026-12-18). *Since 2026-12-18 (owner)* the listener picks one kind of division (Page, Juz', Hizb, Half Hizb or Surah), then From and To in it, as from Juz' 3 to Juz' 5; kinds are never mixed (until then each end had its own, as from page 2 to Juz' 3). Before anything plays it shows where the range begins and ends ("From Al-Baqara, Ayah 1, to Al-Baqara, Ayah 141") and how many Ayahs it holds, and refuses an end before the start or a number past the last. "Play this range" plays it with the same recording rules as above and stops at its end; the player calls it "Your range". The single divisions above ("From here") stay as they were.

- *The range (owner, 2026-12-18, sixth pass):* "Play from this Ayah", "Play to the end of…", the play chooser and the Reciters panel's Playback give way to one **range** in the player, so a listener can play any stretch, such as from the page they are on through the next two Surahs. It lives in the expanded bar (hover, focus or a press on its title; §4.4 above), kept minimal like the rest of it.
  - *One division for both ends (the owner's seventh pass, 2026-12-18, as the Reciters panel's range had it).* The listener picks the **Division** (Ayah, Surah, page, Juz', Hizb or half Hizb; *since the owner's seventeenth pass, 2026-12-22,* Ayah, Surah, page, Juz', Hizb or **End of Quran**), then **From** and **To** in it: from Al-Mulk, Ayah 13, to Al-Haaqqa, Ayah 52; from page 2 to page 21. Changing the division keeps the range where it was, each end becoming the division its Ayah is in. Divisions follow Tanzil's boundaries. (From the sixth pass until then each end had its own kind, as "from page 554 to the end of Surah 64"; that is now set in Ayahs.)
  - *End of Quran (owner, 2026-12-22, seventeenth pass, in place of half Hizb):* nothing to set: it plays from where the listener is reading straight through to the end of Surah An-Naas, and stops.
  - *Where it starts.* Until the listener sets one, the range runs from where they are reading to the end of that Surah and follows them as they read. On a reading page the bar is there before anything plays, named for it ("Surah Al-Mulk"), and its play button plays it ("Play from Al-Mulk, Ayah 1, to Al-Mulk, Ayah 30"); so does the toolbar's Play. A set range stays for the visit; "Start from where I'm reading" goes back.
  - *Said before it plays.* The exact first and last Ayah and the Ayah count, and which recording recites it when the listener's can't play it exactly (the rules of "Ranges and scope" above). An end before the start, or a number past the last, is refused and said so.
  - *After the range:* stop, repeat it, or play what follows (stopping, with a notice, where the recording can't). A range the listener set plays once unless they choose otherwise; while it plays, changing this changes the playback at once.
  - *Play range* or *Add to queue*. A range across Surahs is one queue item per Surah, shown as "Your range".
  - *Two repeat counts (owner, 2026-12-20, tenth pass), in place of "After the range", "Play range", "Add to queue", "When the queue ends", the repeat button and "Following verse by verse":* **Repeat range** (1, 2, … 9, ∞) plays the range that many times, then stops; **Repeat verse** (1, 2, … 9, ∞) plays each Ayah of it that many times before the next. ∞ repeats until the listener stops (or, for a verse, steps on). Both are the player's own settings, remembered on the device, applied at once, with which time this is shown beside each while it plays. Repeat verse is honest: it works only where the player can go back to an Ayah exactly (per-Ayah files, or published timings in a file that seeks exactly); elsewhere each Ayah plays once and the player says so. The bar's own Play plays the range; editing the range while something plays applies to it as soon as the edits rest, carrying on with the Ayah being recited when the new range still holds it. At the end the player stops: Play starts the range again, Next Surah goes on in the Mushaf. The player's "Stop" (X, which closes it) stays. The sync line "Following verse by verse" is gone: the expanded bar speaks only when the recitation can't be followed (§4.5's "not available" state and the lost place, each with its action).
  - *Switches first (owner, 2026-12-21, twelfth pass):* Repeat range and Repeat verse are each a switch, off by default, so the expanded bar stays compact; the 1–9, ∞ count appears beside a switch only once it is on (at the last count chosen, 2 at first), and turning it off plays once again.

- **Mini-player (owner, 2026-12-22, twenty-first pass):** once a recitation is loaded, the folded controls bar is a compact player: the reciter's small photo (or monogram) and name, the Surah, the range, the position to move in, play/pause, next Surah and the volume (on phones, its mute button). Hover, focus or a press opens the full controls as before.

### 4.5 Live Ayah synchronization

Sync depends on the kind of recording, and the UI is truthful about which kind is playing:

| Recording | Current-Ayah highlight | Click Ayah to play | Word highlight |
|---|---|---|---|
| Whole-Surah file with published timings (mp3quran.net v4; 225 of the 236 Hafs recordings offered, in the Surahs whose timings pass validation) | From the published timings; the Bismillah heading highlights during the Bismillah | Seek to the Ayah's start time | Not in v1 |
| The same, in a VBR file (25 recordings; browsers seek in these only approximately, architecture §6) | From the timings while the file plays on from its start. After a move within it: none, with the notice "Verse-by-verse following stopped…" and "Play from the start" | Not offered | Not in v1 |
| Per-Ayah files (EveryAyah) | Exact: each file is one Ayah | Exact | Not in v1 |
| Whole-Surah file without timings, same reciter on EveryAyah | Plays the per-Ayah files instead (row above) | Exact | Not in v1 |
| Whole-Surah file without timings, no per-Ayah files | None. Notice: "Verse-by-verse following isn't available for this recording", with a one-click switch to a recording of the same Surah that has it | Not offered | No |

- The highlight works the same way in all three display modes (§4.2); in the one-Ayah mode, the Ayah shown is the one being recited.
- The highlighted Ayah scrolls into view while it plays, unless the user has scrolled away manually (then a "Return to current Ayah" button appears) or `prefers-reduced-motion` is set.
  - *Centered (owner, 2026-12-18):* in Ayah per line and Mushaf flow the page slides smoothly so the recited Ayah sits at the middle of the reading area as each Ayah begins, calmly in Mushaf flow (an Ayah that begins near the middle moves nothing, so the page never jitters line by line). The moment the reader scrolls by hand (wheel, touch, scroll keys) the sliding stops and "Return to the current Ayah" appears, which centers it again and resumes.
- Timings are never estimated from Ayah length or audio analysis.
- **Default** (approved 2026-12-13): whole-Surah recordings with timings (far wider reciter coverage, no gaps, no file switching while the phone is locked). Per-Ayah recordings, with the next file preloaded, are used for repeat-Ayah and memorization and when a recording has no timings. Locked-screen behavior is verified on real phones at the end of Phase 5.
- *As built (Phase 5):* per-Ayah files are used when a Surah's timings are missing or fail to load and the reciter has a matched EveryAyah folder (8 reciters). Repeat-Ayah uses the timings in the whole file, which works for every timed recording (owner-approved after Phase 5). Locked-screen behavior is not verified yet: it needs real phones.
- The reciter is chosen in the workspace's Reciters panel (in the player bar since the ninth pass; remembered; §4.3); only recordings in Hafs an Asim are offered, since the text is Hafs and the timings follow each recording's own riwayah.
- Per-Ayah playback plays the reciter's Bismillah before Ayah 1 (except Surahs 1 and 9), because the per-Ayah files don't contain it.

### 4.6 Bookmarks and playlists (local)

- Bookmark a Surah, an Ayah, a reciter, or a specific recitation.
- Create / rename / reorder / delete playlists.
- "Continue listening" on homepage — resumes last track at last position.
- Highlighted Ayahs (since 2026-12-22; §4.2), kept and backed up with the rest.
- Export / import bookmarks + playlists as JSON (backup).
- All data in IndexedDB via Dexie. No account required.
- *As built (Phase 7, 2026-12-14):* `/library/` ("My Library", in the header and the phone's section bar) has four parts. **Continue listening**: the last 50 Surahs played, one per Surah and recording, with where each stopped (a time, the Ayah for per-Ayah recordings, or "Finished"); Continue plays from there, Play again from the start; entries can be removed or the history cleared. **Playlists**: create, play (through once, then stop), rename, reorder, remove items, delete (with a confirmation); items keep their Ayah range; an item whose recording is no longer offered is marked and skipped, never silently dropped. **Bookmarks**, grouped: Ayahs (linking to the Ayah), Surahs, favorite reciters, recitations (a Surah in one recording, with Play). **Backup**: saves bookmarks and playlists as a JSON file and loads one back; loading adds to what is saved (nothing is removed; a playlist is replaced only by a newer copy of itself), and a file with anything invalid in it is refused whole, with a sentence saying why. Bookmarks are toggles on every Ayah, in the reader's listen row (the Surah), on each Sheikh's page (favorite) and in the full player (this recording); "Add to a playlist" is on every Surah of a Sheikh's page, and the full player saves its queue as a playlist. The home page shows the three latest "Continue listening" Surahs for a listener who has played something. Limits: 5,000 bookmarks, 200 playlists of up to 500 items, 50 history entries; reaching one says so. Where the browser won't keep IndexedDB (some private modes), every library control is hidden and the library page says why.

### 4.7 Downloads

- Offer "Save for offline" only for sources whose terms allow personal download. Each source's status is recorded in the architecture doc's source table; a source with unknown terms is stream-only until confirmed.
- Downloads go into the PWA's Cache Storage and are listed under "Downloaded".
- Show size and allow deletion.
- Never offer "download" for YouTube videos.

### 4.8 Dawah video library

- Owner-curated JSON of speakers, series/collections and individual videos (model in architecture §12). Adding a Sheikh, channel, playlist or video never requires a component change.
- First speaker: **Sheikh Amgad Samir** (YouTube `@amgad_samir`). A script lists his latest videos as *candidates*; only the videos the owner approves are published.
- Titles are the creator's own. Descriptions and English titles are shown only when the owner writes them (YouTube descriptions on this channel are mostly empty); they are never machine-written.
- Shorts (vertical videos) are supported as a format.
- Sheikh page: bio (owner-written), video list, thumbnails from YouTube.
- Video page: embedded YouTube IFrame player, title, description, Sheikh link, "related in this series".
- Categories: Lectures, Quran Reflections (extensible).
- Search across titles, Sheikh names, and descriptions.
- Featured videos row on homepage.

### 4.9 Search (global)

- Searches: Surah names, Ayah text (Arabic and translation), reciters, Sheikhs, video titles.
- Diacritic-insensitive Arabic matching.
- Keyboard shortcut (`/` or `Ctrl/Cmd+K`).

### 4.10 Footer and About

- Footer: About/Sources link. **No contact email for now** (owner, 2026-12-13). If one is added later, it comes from `content/site.json`; while that is empty the footer shows no address (never a placeholder that doesn't work). How visitors send corrections and takedown requests is decided before launch.
- About/Sources page: Tanzil attribution and link, translator names, audio sources, timing sources, font licenses. A reciter's photo whose licence asks for a credit is credited here too (none today).

### 4.11 Theme and language

- Light and dark themes, both polished (not inverted).
- Arabic (RTL) and English (LTR), selectable; auto-detected from `navigator.language` on first visit.
- Theme and language persist.

### 4.12 Hadith

*Added 2026-12-22 (the owner's twenty-third pass).* A section beside Quran and Reciters, in the top bar and the phone's tab bar, at `/hadith/`. Its content is HadeethEnc.com's, the source the owner approved on 2026-12-22: 3,582 Hadiths in Arabic, 2,328 of them also in English (architecture §3, Hadith).

- **Finding a Hadith.** One search field: words of the Hadith in Arabic (marks, letter variants and punctuation ignored) or in English, a narrator's name, or a collection and number in either language and either digits ("bukhari 1258", "صحيح البخاري ١٢٥٨"). Three filters: collection (the nine compilers named most, and the others), grading, narrator (those named in two Hadiths or more). The source's topics, seven with those under them, are the way in without a search. A search and its filters are in the address, so they can be shared and "back" returns to them. *The source has no list of the collections' own books* ("Book of Prayer"); its topics stand in their place, and nothing is made up to fill them.
- **One Hadith.** Its text in Arabic, then in English; a reference card with the narrator, the source's attribution (التخريج), the numbers in the collections where its references give them, the grading (الحكم) in the source's own words, and its topics; the explanation (الشرح), the lessons drawn from it and the meanings of its words; the books cited. On the English pages the Arabic explanation is one press away. Previous and next go through the results it was opened from.
- **Honest states.** A Hadith without an English version says so on the English pages and is shown in Arabic; nothing is translated by machine. A text that opens without naming a narrator says "As the text of the Hadith names them". An attribution naming none of the nine compilers is "Other compilers"; a grading that isn't simply sahih or hasan is "Other or detailed grading", and is always shown whole.
- **Verifying it.** Links to the same Hadith on HadeethEnc.com; on sunnah.com by its number, where that number was checked against the collection's text; and to a search for its first words on Dorar.net (الموسوعة الحديثية) and sunnah.com. Links only: nothing is read from those two sites (architecture §3).
- **Not in this version:** saving a Hadith in My Library, sharing one as a picture, a Hadith's isnad drawn as a chain, other languages (HadeethEnc has 70 more), and Hadiths in the global search (§4.9).

---

## 5. Non-functional requirements

- **Performance budget** (approved 2026-12-13): first-load JavaScript ≤ 200 KB gzip on any page (the framework alone measured 150 KB in Phase 1, so the original 150 KB target can't hold); Dexie, search, Tafsir and the full player (since 2026-12-18 the bar's expanding controls, in the same on-demand dock) load on demand; Largest Contentful Paint < 2.5 s on a mid-tier phone over 4G; < 100 ms response for player controls.
- **Accessibility**: WCAG 2.2 AA. Every control keyboard-operable, screen-reader labels in active language, focus visible, color contrast ≥ 4.5:1 for body text.
- **Phones** (owner, 2026-12-22, twenty-second pass): every page and reader state usable from 320px wide and with the phone held sideways, in both languages and themes: nothing past the window's sides, nothing cut that has room, everything pressed about 44px tall to a finger, and what floats kept inside the window and off the player (design system §4, Phones and touch).
- **SEO**: statically-rendered HTML for all public pages; `lang` and `dir` attributes correct; `<title>` and `<meta description>` per page; Open Graph tags; canonical URLs; sitemap.
- **Offline**: PWA. After first visit, the shell + current Surah text are available offline. Downloaded audio plays offline.
- **Privacy**: no third-party scripts except the YouTube IFrame (loaded only on Dawah pages, with `youtube-nocookie.com` host). No analytics in v1.
- **Browser support**: evergreen Chrome, Firefox, Safari, Edge; iOS Safari 16+; Android Chrome latest two majors.
- **Localization-ready**: all UI strings in locale files (`ar`, `en`), no hardcoded text in components.

---

## 6. Content model (high level)

```
content/
  site.json            # contact email, defaults (Alafasy, Saheeh International)
  surahs.json          # 114 entries — number, names, type, ayahCount, juz range
  quran-uthmani.json   # Tanzil Uthmani text with Tanzil's license block, immutable
  translations.json    # the translation and Tafsir editions offered: a snapshot of Al-Quran Cloud's list; the texts are fetched when read
  reciters.json        # normalized merged list with source+slug mapping
  featured.json        # featured reciters, surahs, videos
  hadith/              # a snapshot of HadeethEnc.com, never edited by hand (§4.12)
    ar.json, en.json   # its texts, one Hadith a line, with its version blocks
    topics.json
    source.json        # versions, dates and checksums
    confirmed-numbers.json  # the numbers in the collections that were checked
    narrators.json     # the names one companion goes by, joined by hand
  dawah/
    speakers.json      # owner-curated speakers and their channels
    categories.json
    series.json        # collections and series
    videos.json        # owner-approved videos only
    candidates/        # script suggestions, never rendered
  timings/
    {reciter}/{surah}.json  # optional, after v1: word timings for per-Ayah files (quran-align)
```

Whole-Surah Ayah timings (mp3quran.net v4) are fetched at runtime and cached, not bundled.

All of these are flat, versioned, typed on load. Adding a reciter or a video is a single JSON edit — never a code change.

---

## 7. Out of scope for v1

- User accounts and cloud sync.
- Prayer times, Qibla, Duas, Islamic calendar. (*A Hadith library was on this list until the owner's twenty-third pass, 2026-12-22: §4.12.*)
- Native mobile apps (PWA covers the mobile case).
- Comments, forums, reviews, ratings.
- Donations / Zakat flows.
- Admin dashboard (content is JSON-edited for now; CMS revisited in v2).
- Server-generated OG images.
- Push notifications.

Explicitly keeping v1 small is how we ship it.

---

## 8. Risks and open questions

1. **Al-Quran Cloud availability** — community-run; no SLA. Mitigation: cache aggressively, bundle fallback translations, allow switching translation source without code changes. Today (Phase 4): the Arabic text never depends on it; translations and Tafsir use the browser's HTTP cache, and a failure shows the error state with "Try again". Offline copies come with Phase 10.
2. **Quran Foundation API shift** — the official Quran.com API moved behind OAuth2 and may tighten terms. Mitigation: do not depend on it in v1; evaluate as an opt-in alternate provider only.
3. **Audio licensing is informal.** EveryAyah and mp3quran.net publish no formal terms (downstream mirrors call EveryAyah audio public domain, which is unconfirmed). Mitigation: stay non-commercial, attribute each source, keep downloads off until terms are confirmed, honor any takedown request from a reciter or rightsholder. *Since 2026-12-22* a reader can also make a video with up to three minutes of a recitation (§4.2, architecture §6a), which leaves the site when shared: the owner should confirm this before launch (roadmap, Phase 11).
4. **Timing-data coverage** — mp3quran.net v4 publishes Ayah timings for 270 of its 300 recitations (checked in Phase 1). The other 30 use the honest "not available" state (§4.5).
5. **Owner-curation workload** — Sheikhs and videos are manual. Mitigation: edit a JSON file; v2 may add a simple auth-gated editor.
6. **PWA audio-download size** — a full Surah set per reciter is hundreds of MB. Mitigation: per-Surah download only, show size, warn at > 100 MB.
7. **YouTube embed privacy** — using `youtube-nocookie.com`; still a third-party request. Mitigation: load only on user click (click-to-play poster) to avoid cold-page tracking.
8. **Tafsir licensing** — Phase 1 found Arabic Tafsir (al-Muyassar and five others) but no verified free source for Ibn Kathir or English Tafsir. Mitigation: ship only owner-confirmed sources; hide the panel otherwise.
9. **The Complex's calligraphy in shared pictures** — a picture or video a reader makes carries the Surah's title in the King Fahd Complex's calligraphy, away from the site. Its published terms allow websites and software and keep printing to the Complex; whether they cover files people pass on (and may print) isn't stated. Mitigation: the owner reads the terms before launch (roadmap, Phase 11); if they don't allow it, the banner's title is drawn in the Layla Thuluth face already on the site (OFL).
10. **Making a video depends on the browser** — MP4 with AAC sound, H.264 and the system's share sheet differ between Safari, Firefox, Chrome and the phones' versions, and only Chromium on Linux could be tested during development. Mitigation: the dialog looks at what the browser can do and says so beforehand; a manual pass on real devices before launch (roadmap, Phase 11).
11. **Hadith from one source** — HadeethEnc is a selection, not the whole Sunnah, and its gradings are the ones it chose. Mitigation: the page names the source and its version, says it is a selection when a search finds nothing, and links to other sites for comparison. New versions are taken by hand (architecture §3), so the site can lag behind the source.

---

## 9. Success criteria

Launch is ready when:

- Every journey in §3.2 completes without workarounds.
- Lighthouse on the homepage: ≥ 95 Performance, 100 Accessibility, 100 Best Practices, ≥ 95 SEO on both mobile and desktop.
- All content is loaded from `content/` — grep finds no hardcoded reciter name, Sheikh name, or video ID inside `src/components`.
- Full RTL pass: every page, every component, both themes.
- Offline pass: install PWA, turn off Wi-Fi, home + last-read Surah + downloaded audio still work.
- No console errors or warnings on any route.
