# Deployment

**Where Suhuf is now (2026-12-22): https://suhuff.vercel.app**, the owner's test site on Vercel (two f's). Every push to `main` updates it. It is the current preview, not the launch: that address may change, and the questions before launch are still open (roadmap, Phase 11).

| What | Where | Set up with |
|---|---|---|
| The site, static files only | Vercel, from `main` | This page |
| The live videos: a small Worker and its database, beside the site | Cloudflare, once the owner puts them there | [LIVE_UPDATES_PLAN.md, section 2](LIVE_UPDATES_PLAN.md#2-setting-it-up) |

**If the site gets another address:** add it to `SITES` in `worker/wrangler.jsonc` and run `pnpm live:deploy`; otherwise browsers refuse the live videos there, and it shows only what it was built with. That is also the case at Vercel's own long preview addresses.

## A test site on Vercel

*The owner's choice, 2026-12-22: put the project online over HTTPS and try it on a real phone, before anything else is built. Done the same day. Cloudflare Pages stays the plan for the launch (architecture §2, §12) until the owner says otherwise.*

### Is the project ready?

Yes, as it is. **No `vercel.json` and no rewrites are needed.** Checked 2026-12-22 on a fresh clone of `main` with Vercel's own command-line tool (`vercel build`, 69.8.0), outside the project:

| | |
|---|---|
| Framework | Recognised as Next.js with `output: 'export'`; what it publishes is `out/`, file for file, and no server functions |
| Build | `pnpm build` whole, so the checks of the 6,236 Ayahs, the 3,582 Hadiths and the Dawah titles run on Vercel too, and a difference stops the deployment. About 20 seconds here |
| Node and pnpm | Node 26 from `engines` ([offered by Vercel](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)); pnpm 12.29.0 from `packageManager`; the same whole build passes when it starts from pnpm 10, which Vercel may pick for a new project |
| Addresses | `trailingSlash` becomes a redirect (`/en/quran/2` to `/en/quran/2/`); all 4,921 files and the 1,070 different addresses the pages link to are found; an unknown one gets our 404 page. `?id=`, `?v=` and `?tab=` are read in the browser, so they need nothing |
| Caching | The scripts, styles and fonts, whose names change with their content, are kept for a year. The pages should be asked for again each time (Vercel's default, not seen here) |
| In a browser | 37 of the browser tests, phones included, on Vercel's own output |
| Limits | Built files: [none on their number](https://vercel.com/docs/limits). From the command line: 15,000 source files and 100 MB; the project has some 950 and 37 MB |

**Not checked:** Vercel's real servers. The first deployment does that. One thing there could stop it, the author of a commit: see *If Vercel blocks a commit*, below.

**The free plan (Hobby)** is for [personal, non-commercial use](https://vercel.com/legal/terms), which Suhuf is, with [100 GB and a million requests a month](https://vercel.com/docs/plans/hobby). Past that, Vercel [can pause the site](https://vercel.com/docs/limits/fair-use-guidelines). Far more than testing needs; to be weighed again if Vercel were ever to host the launch.

### From the dashboard (recommended)

1. Go to [vercel.com/new](https://vercel.com/new) and sign in with GitHub. If asked for a plan, choose **Hobby**.
2. Under *Import Git Repository*, find **Suhuf** and press **Import**. If it isn't listed, follow the link there to let Vercel's GitHub app see that repository.
3. Change nothing in the settings: Framework Preset **Next.js**, Root Directory `./`, the build and output settings at their defaults, no environment variables.
4. Press **Deploy** and wait for it to finish. In the log, the three lines beginning `verify-` say that the texts match.
5. Open the project's **Domains** and take the short address, such as `suhuf.vercel.app` (the name may differ). **Use that one on the phone.** The long addresses with random letters [ask for a Vercel login](https://vercel.com/docs/deployment-protection). If the short one does too, look in the project's *Settings*, *Deployment Protection*: it should say *Standard Protection*.

From then on, every push to `main` updates that address by itself. Other branches get a preview, behind the login.

Vercel's site couldn't be opened from the development environment, so a button's name may differ a little.

### From the command line, instead

In the project's folder, up to date (`git pull`):

```bash
npx vercel@latest login
```

```bash
npx vercel@latest --prod
```

The first run asks a few questions, more or less these: say yes to setting up, choose your account, no to linking an existing project, and keep the suggested name, folder and settings. It uploads the project, builds it on Vercel and prints the address. Later runs only need the second command. It makes a folder `.vercel/`, which isn't in Git.

### Worth knowing

- **Leave Web Analytics and Speed Insights off.** They are Vercel's visitor measuring; Suhuf has none.
- **The address is public,** and search engines may find it. The questions open before launch (roadmap, Phase 11) are still open, the reciters' photos among them.
- **What the phone keeps** (My Library, follows, settings) belongs to that address and doesn't move to another. My Library's backup file does.
- **Vercel builds the site alone.** `wrangler`, the tool for the Worker, is installed with the other development tools and not used there; the Worker is put online from your computer.
- **If a build fails,** the last lines of its log say why: keep them.
- **To take it down:** the project's *Settings*, at the bottom, *Delete Project*.

### If Vercel blocks a commit

Most commits here are made by Claude, under that name. On the free plan Vercel deploys a **private** repository's commits [only when their author is the account's owner](https://vercel.com/docs/deployments/troubleshoot-project-collaboration). Suhuf's repository is public, so this shouldn't apply (keep it public), but some people report [such blocks](https://community.vercel.com/t/vercel-hobby-plan-deployment-blocked-by-claude-code-ai-co-author-attribution/35972) all the same. If a deployment says it was blocked because of the commit's author, put a commit of your own on top, from your computer:

```bash
git pull
```

```bash
git commit --allow-empty -m "Deploy"
```

```bash
git push
```

Your Git's email must be one that your GitHub account knows. Don't buy the Pro plan for this: if it doesn't help, Cloudflare Pages is the way already planned.

## On the phone: what to try first

In this order. Note the phone, the browser and what you saw. If something fails, a screenshot says most.

**1. The reader** (`/ar/quran/`, then a Surah)
- [ ] *Reading settings*: **Ayah per line**, **Mushaf flow**, **One Ayah**. No mark is cut, nothing scrolls sideways, nothing hides behind the player or the browser's bars.
- [ ] **Mushaf flow, a whole page** (`/ar/quran/2/#page-5`, Ayahs 25 to 29): its fifteen lines stand whole on the screen, clear and large enough to read, with nothing over them. Scroll down: the bars go; tap the text: they come back; tap again: they go.
- [ ] **Scroll on through twenty pages or so**, down and then up, slowly and with a flick: the text moves only with your finger. No jump, no slip to the side, no bounce at the ends. This was tested with an emulated phone; an iPhone decides.
- [ ] **Page by page** (tap the text, then the last button of the small bar at the top): swipe right for the next page, left for the one before; one swipe turns one page, and a slanted swipe doesn't move the page up or down. The page stands whole. Tap: the buttons come and go. Pinch to zoom still works.
- [ ] Play from there: the player is a strip at the bottom edge, under the last line and clear of the iPhone's home bar, and the page turns after Ayah 29.
- [ ] Tap the reciter's name in that strip: the strip itself grows upward and shows everything on one surface; nothing opens beside or over it. Tap the name again: it folds.
- [ ] One Ayah: next and previous; the frame stays in place while the Ayah changes. Try Al-Baqarah 282, the longest.
- [ ] **Bookmarks**: tap an Ayah's number, then the bookmark in the small menu: a ribbon shows under the number. Open *Surahs* at the top, then the bookmark tab: it is there, and a tap goes to it.
- [ ] **Stop and resume**: read a page or two, close the browser, open the home page: "Continue from …" goes back to where you were. Open *Quran* instead: the same is offered at the bottom.
- [ ] Press long on a word and drag the handles over a few lines: the phone's own selection, with Suhuf's menu under it, not over the lines selected. On Android the band is Suhuf's, one clean shape; on an iPhone it is the system's.
- [ ] Turn the phone sideways, switch dark and light, Arabic and English.

**2. Sound with the screen locked** (the one most likely to differ from the tests)
- [ ] Play a Surah, lock the phone and wait two minutes: the sound goes on.
- [ ] The lock screen shows the Surah and the reciter; pause, play and next work there.
- [ ] From one Surah into the next while locked. A Surah stops at its end unless the range goes further: open the full controls and choose a range such as *Juz'* 30 first.
- [ ] From one Ayah's file to the next while locked: Abu Bakr Al Shatri, As-Saffat (37), which plays from a file for each Ayah. The hardest case for a phone; note it if the sound stops between two Ayahs.
- [ ] Unlock: the highlight is on the Ayah being recited. A phone call or another app's sound: it pauses, and comes back with Play.

**3. Sharing** (press long on an Ayah, then **Share** in Suhuf's menu, below the selection)
- [ ] Suhuf's menu and the phone's own don't cover each other.
- [ ] **Text**: Copy text, paste it in WhatsApp; every mark is there.
- [ ] **Photo**: Save, and Share to WhatsApp, with *Rounded frame* on and off.
- [ ] **Video**: one short Ayah first. It plays with sound, the Ayah matches the recitation, and WhatsApp and Instagram accept it. If the dialog says what this browser can't do, note its words.
- [ ] **The words in it** change colour with the voice, and the waveform fills without a jerk: compare a reciter whose note says the published times are used with one whose note says an estimate.
- [ ] **Background sound**: open it, turn on *Rain*, press *Listen with the recitation*, move its slider. Listen with headphones to all six: they were made by calculation and nobody has judged them by ear yet. Then make a video with one: it is under the recitation, never over it.
- [ ] **Ready to post**: with the first choices, make 10 to 20 seconds and put it in TikTok, Instagram (Reels) and YouTube (Shorts), as a draft or for yourself alone. Look at it *inside each app*: the Ayahs, the names and the reciter are clear of its buttons and of the caption; the cover is the Surah's title; it starts again without a jump; the sound is there. A screenshot of each app says exactly what to move.
- [ ] Turn on what is off at first: translation, Juz' and page, progress bar, time left, another mood, the reciter's picture as a circle. Close and open the dialog: the choices are still there.

**4. Hadith** (`/ar/hadith/`, then in English)
- [ ] The Hadiths are there at once, the Arabic clear. Slide the collections and the topics sideways with a finger: the page itself doesn't move. Choose one of each: the count and the cards change.
- [ ] Open *Explanation* in a card, then *Full details*, then go back: the same card is on the screen.
- [ ] Search for a word, then "بخاري 1258". A long Hadith opens with *Show the whole text*.

From "Check it elsewhere" on each:
- [ ] `/hadith/read/?id=1751`, `3045` and `3395`: sunnah.com opens the same Hadith.
- [ ] `66540`: only searches, as its number isn't confirmed. `65211`: in Arabic only, and the English page says so.
- [ ] Dorar.net's search opens with results.

**5. Dawah**
- [ ] The videos' pictures are there, Shorts upright; under the button at the end of the bar (*View options*), *Show pictures* off: they go, also after a reload.
- [ ] The kinds slide sideways under the finger, and the page doesn't; *Book explanations*: the books first, then their videos.
- [ ] **Discover**: follow two or three; nobody moves. Search a scholar's name: the way to their page is the first result.
- [ ] Play a video in the feed: picture, sound, full screen, phone turned. Start another: the first pauses.
- [ ] Start a recitation, then a video, then the other way round: each pauses the other.
- [ ] **Follow** a scholar, close the browser, open Dawah again: it opens on *Following*.
- [ ] **Show Shorts** off (under the same button): they leave the feed and the home page, also after a reload.
- [ ] A scholar's page: the tabs, the search, and the arrows button that turns the order around.
- [ ] Once the live videos are on: a video uploaded since the last build is in the feed within about two hours, opens and plays.

The full list for launch, computers included, is in the roadmap, Phase 11.
