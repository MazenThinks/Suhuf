# Live updates and phone notifications

**Status (2026-12-22): step 1 is approved by the owner and built: the live videos. Steps 2 and 3 are plans only:** YouTube's own notices, and notifications on phones. Nothing of them is approved or in the code: no queue, no Service Worker, no manifest, no "Notify me" button, and nothing about a visitor is kept anywhere. *2026-12-23:* the look is every two hours, by the owner's wish.

| | What | State |
|---|---|---|
| **1** | A small program at Cloudflare looks for new videos every two hours; the Dawah pages and the home page show them without a new build | **Built.** Waits for the owner to put it online (section 2) |
| 2 | YouTube tells it of an upload, usually within moments (WebSub) | Planned, not approved |
| 3 | Notifications on phones, for the channels a visitor follows | Planned, not approved |

What the owner asked for: new videos on the Dawah pages minutes after they are uploaded, without rebuilding 4,900 files; and notifications on phones, for the channels a visitor follows, at no cost.

## 1. Step 1, as built

```
YouTube Data API ◄──(every 2 hours: each channel's newest)─ Worker "suhuf-live" ──► D1: videos, channels
                                                               ▲
        Dawah pages, home ──(GET /latest.json?since=…)─────────┘
```

A Worker (`worker/`) and a database (D1), beside the static site and never in front of it. **If it is down, over a daily limit, not set up or deleted, Suhuf is exactly the site that was built:** the pages ask, wait 8 seconds at most, and show what they have. The other pages (Quran, Hadith, Reciters, Library) never ask it for anything.

**The look** (`worker/src/look.ts`), at 7 minutes past every second hour (the owner's choice, 2026-12-23, as for the check on their computer; half-hourly as first built, never put online):

1. Asks YouTube's API for the newest 50 of each channel in `scholars.json` and `shows.json` (1 unit a channel), least recently asked first, 20 channels a run at most.
2. Asks for the length, shape and whether it may be embedded of those it doesn't know (1 unit for 50). A premiere waits until it is out.
3. Fills the rest of that request with videos it knows, so each is read again within a day: a changed title is changed here too, and a video deleted or made private leaves. An answer that suddenly knows none of them is taken for a fault and removes nothing.
4. Writes it all at once, and deletes what is over 60 days old or belongs to a channel no longer chosen. Nothing YouTube's API gave is kept 30 days without being read again, as [its rules](https://developers.google.com/youtube/terms/developer-policies) ask.
5. At a refusal (quota, too many requests) it stops until the next look. The first look at a channel finds nothing "new", only what it has.

It uses the same code as the scripts here (`scripts/dawah-youtube.mjs`, `dawah-catalog.mjs`), and only the API with the owner's key, which YouTube allows; never its feeds or pages.

**The answers** (`worker/src/index.ts`):

- `GET /latest.json?since=2026-12-22`: what came since that day, in the shape of `/data/dawah/updates.json`; hidden videos left out. Kept ready as one row, so a visit reads one row. Browsers may keep it for a minute.
- `GET /status`, for the owner: whether the key is set, how many videos, and each channel with its last look and what went wrong. Opened before there has been any look, with the key there, it makes the first one itself, so that setting up needn't wait two hours; never again after that.
- **Who may read them (CORS):** `https://suhuff.vercel.app`, and `http://localhost` and `http://127.0.0.1` on any port. Other sites' pages are refused by the browser. A new address of the site goes into `SITES` in `worker/wrangler.jsonc`, then `pnpm live:deploy`. (Opening the address by itself always works: what it says is public.)

**On the pages** (`lib/dawah/live.ts`, `arrivals.ts`):

- Each video takes its place by date, with its scholar, show and "New" mark: in the feed, in the search, on the scholar's page, among the home page's four. It opens and plays on its own page, though the site was built without it. The same rules as for the library say what is a Short or hidden.
- If it comes while the page is opening and nothing has been touched, it is simply there; later, it waits behind "Show N new videos", so nothing moves under the reader. A page left open asks again when it is returned to, after ten minutes.
- `"live"` in `content/site.json` is the switch. While it is `null`, the pages ask nothing and say what they said before.
- **Not live:** playlists and book explanations (a video joins them with the next catalogs), the Atom feeds, and pages for search engines. These come with a build.

**The library stays in the repository.** `pnpm content:dawah-check` and the exports go on as they are; what they bring in is simply already known. **Bring the new videos in and commit them every month or so:** after 60 days a video leaves the live ones, and if no build knows it by then, it is gone from Suhuf until the next export.

**New videos without the owner's look** (approved 2026-12-22): a chosen channel's upload shows at once, and the owner hides what they don't want (section 2).

**What it keeps about visitors: nothing.** No table for it, no logs (`observability` is off), no cookies. Cloudflare sees each request's address, as any host does. The About page says so as soon as the switch is on, with what YouTube's rules want said about its API.

## 2. Setting it up

Once. You do these steps, since they need your accounts; never put a key into a file or a message. The commands run in the project's folder.

1. **A free key for YouTube's API.** In the [Google Cloud console](https://console.cloud.google.com/): a project, *APIs & Services*, *Library*, enable **YouTube Data API v3**; then *Credentials*, *Create credentials*, *API key*. Restrict it to that API; leave its *Application restrictions* at *None* (Cloudflare has no fixed address). No card is needed. Keep it at hand for step 5.

2. Bring the project up to date:

   ```bash
   git pull
   ```

   ```bash
   pnpm install
   ```

3. Sign in to Cloudflare. A browser opens; a free account is enough:

   ```bash
   pnpm exec wrangler login
   ```

4. Put the Worker online. The first time, this also makes the database `suhuf-live` and its tables:

   ```bash
   pnpm live:deploy
   ```

   It may ask for a name for your `workers.dev` address (any free one; it becomes part of the address) and whether to apply `0001_live.sql`: yes to both. It prints the address, `https://suhuf-live.….workers.dev`: keep it for step 7. A yellow note recommending another tool, `cf`, can be ignored.

5. Give it the key. Paste it when asked; it goes to Cloudflare, encrypted, and isn't shown again:

   ```bash
   pnpm live:key
   ```

6. **Look whether it works:** open the address with `/status` at the end. The first time it looks at the channels itself, which takes some seconds. Then `"key": true`, and each channel has a `looked` time and `"error": null`. (`"key": false`: the key takes a moment to arrive; reload.) From then on it looks by itself every two hours, at 02:07, 04:07 and so on, UTC; a new schedule can take [up to 15 minutes to start](https://developers.cloudflare.com/workers/configuration/cron-triggers/).

7. **Turn it on.** In `content/site.json`, put the address where `null` is, without a slash at the end:

   ```json
   "live": "https://suhuf-live.….workers.dev"
   ```

   ```bash
   git commit -am "Turn on the live videos"
   ```

   ```bash
   git push
   ```

   Vercel builds, and https://suhuff.vercel.app asks the Worker from then on.

**If Cloudflare asks for a card** or a paid plan at any step, stop: nothing here needs one.

### Afterwards

- **Hide a video at once** (its link, or Suhuf's, or its id), and bring one back:

  ```bash
  pnpm live:hide "https://www.youtube.com/watch?v=XXXXXXXXXXX"
  ```

  ```bash
  pnpm live:show "https://www.youtube.com/watch?v=XXXXXXXXXXX"
  ```

  It leaves within a minute or two. The command prints a line for `content/dawah/videos.json`, which keeps it out of the library too.
- **A new scholar or channel:** after editing the files, `pnpm live:deploy` again, since the Worker carries its own copy of the list. The same after any change in `worker/`.
- **To turn it off:** `"live": null`, commit, push. To remove it altogether: `pnpm exec wrangler delete --config worker/wrangler.jsonc`, then `pnpm exec wrangler d1 delete suhuf-live`.

**When `/status` shows an error:** `HTTP 400` the key is wrong (`pnpm live:key` again); `HTTP 403` the API isn't enabled, the key is restricted to something else, or the day's quota is used up; `HTTP 404` that channel is gone; `no answer` YouTube didn't answer, and the next look tries again. An empty page with 503: the database's tables are missing (`pnpm live:deploy` again) or a daily limit is reached.

## 3. Steps 2 and 3: the plan

*Not approved, not built. What it says of the Worker's look and of the live videos is section 1 now.*

```
YouTube ──(WebSub: "there is something new on this channel")──► Worker ──► D1: videos, leases,
   ▲                                                              │  ▲        subscriptions
   └──(API: its length, shape; every 2 hours: "what did I miss?")──┘  │
                                                                  │  └── Queue: 15 phones at a time
  Dawah pages ◄──(GET /latest.json, about 2 KB)───────────────────┤            │
  Visitor's phone ◄── Apple, Google, Mozilla or Microsoft's push service ◄─────┘
```

### 3.1 Hearing of an upload within moments (step 2)

1. **Subscribing.** For each channel in `scholars.json` and `shows.json`, the Worker asks Google's hub (`pubsubhubbub.appspot.com`) to be told of the channel's feed. The hub checks with a question to the Worker's address, which answers only for channels it asked about.
2. **Renewing.** A subscription ends by itself, silently. Google doesn't document after how long; others report five days. The hub names the length when it confirms, the Worker keeps it, and the two-hourly run renews any with under two days left.
3. **A notice** carries a video's id, channel, title and date. It is believed only if it is signed with the secret the Worker gave the hub (HMAC); anything else is ignored. The same notice comes again when a title is changed: a known video only has its title brought up to date.
4. **Looking it up.** One API request (`videos.list`, 1 unit) gives length, shape, whether it may be embedded and whether it is public. A premiere waits until it is out. If the API doesn't answer, the video is shown without a length, and the next run fills it in.
5. **What was missed.** The two-hourly look goes on as it is, and also renews subscriptions.

*Worth knowing:* the look alone, every 5 minutes instead of every two hours, would find everything within 5 minutes, with no hub, no renewing and no signatures: 9 channels × 288 = 2,592 of the 10,000 free units a day, and one more request a look; enough for about 30 channels. It is one line in `worker/wrangler.jsonc`, and may make step 2 unnecessary.

### 3.2 Notifications (step 3)

1. **Turning them on.** "Notify me" on the Dawah page and beside Follow, shown only where the browser can do it. A press asks for permission, never before. The device then gets an address from its maker's push service, and sends the Worker that address, its two public keys, whom it follows, its language and whether it hides Shorts.
2. **Changing.** Follow or unfollow someone and the list is sent again. Turning it off deletes everything about the device at once.
3. **Sending.** A new video goes into the queue. Each step takes the next 15 devices that follow its channel or its scholar, encrypts a message for each (required by Web Push) and sends it, then queues the next 15.
4. **What it says.** The scholar's name, the video's title as the channel wrote it, and a link to its page on Suhuf. A video sent twice replaces itself rather than showing twice.
5. **Cleaning up.** A device whose push service answers "gone" (404 or 410) is deleted.
6. **Not sent:** Shorts to those who hide them, a channel's older videos found late, and anything over a day old.

**The follow list is ready for this.** It is one list of scholar and channel ids (`lib/dawah/follows.ts`), the same ids the hub and the API use. The Worker keeps the list as it is and matches a video's channel and scholars against it, so a channel added to a scholar later is included without the visitor doing anything.

### 3.3 iPhone and iPad

- Web Push works from iOS 16.4, and **only for a site added to the Home Screen**: in Safari, Share, "Add to Home Screen", then open Suhuf from its icon and press "Notify me" there. In a Safari tab the page would show these steps instead of a button that can't work.
- **An app on the Home Screen has its own storage.** Follows, My Library and settings from Safari aren't there. The steps say so; My Library's backup file carries the library over, follows are chosen again.
- Android and computers need none of this: Chrome, Edge and Firefox do it in a normal tab, Safari on a Mac too.
- Messages would be written so that iOS 18.4 and later can show them without running any of our code ("declarative" Web Push); older ones and other browsers use the Service Worker.

## 4. Why these pieces

| Choice | Instead of | Because |
|---|---|---|
| A Worker | Pages Functions | Functions can't run on a schedule, and renewing and catching up need one. They count against the same limits anyway |
| A Worker beside the site | Serving the whole site from one Worker | A mistake or a used-up limit can't reach the Quran pages. (Cloudflare now recommends Workers for new sites too; hosting is a separate decision) |
| D1 | KV | "Everyone who follows this channel" is one question to a database. KV can't ask it: it would mean reading through all keys, with 1,000 list requests, 1,000 writes and 1,000 deletes a day, and changes that take a minute or more to be seen everywhere |
| D1 for the live feed too | KV beside D1 | A second store with a copy of the same thing. If D1 proves slow for far-away visitors, KV can be put in front of it later without changing the page |
| A queue | Sending all at once | A free Worker gets 10 ms of processor time and 50 outgoing requests a run. Encrypting one message took 0.43 ms and signing 0.06 ms on this machine: about 15 a run is safe. **To be measured on Cloudflare first**; the number is a setting |
| Our own encryption code (some 60 lines of the browser's standard crypto) | A push library | No dependency, and it is tested against the standard's own published example |

**Tools:** `wrangler`, Cloudflare's own command-line tool, for development only (approved 2026-12-22, pinned in `package.json`). Nothing of it is in the site. It recommends its newer `cf` tool; staying with the approved one is fine as long as it works.

## 5. Free limits, and how much is used

Looked up 2026-12-22. The Workers Free plan has no charge to run up: a limit reached means an error until midnight UTC, not a bill, and the site goes on as it was built.

**Step 1,** with the 9 channels of today:

| Limit (free plan) | Allowed | Used | Reached at |
|---|---|---|---|
| [Worker requests](https://developers.cloudflare.com/workers/platform/limits/) | 100,000 a day | One a visit to the home or Dawah pages (one page load, not one a video), 12 looks | About 99,900 such visits a day |
| [Processor time](https://developers.cloudflare.com/workers/platform/limits/) | 10 ms a run | A look: 4 ms the first time, 1.4 ms after. A visit: 2 ms, then 0.6 ms. *Measured on the development machine; Cloudflare's processors differ and couldn't be tried* | Some 20 channels a look are planned for |
| [Outgoing requests](https://developers.cloudflare.com/changelog/post/2026-02-11-subrequests-limit/) | 50 a run | 10 to 11; every one tried twice at worst | 20 channels a run is the Worker's own limit; more take turns, so 40 channels are each looked at every four hours |
| Scheduled runs | 5 schedules an account | 1 | Not reached |
| [D1](https://developers.cloudflare.com/d1/platform/limits/) rows read | 5 million a day | One a visit, some hundreds a look | Not before the requests |
| D1 rows written | 100,000 a day | Under 200 a look, under 2,500 a day (reckoned) | Not reached |
| D1 size | 500 MB a database | Under 1 MB: 60 days of videos | Not reached |
| [YouTube API](https://developers.google.com/youtube/v3/determine_quota_cost) | 10,000 units a day | About 120 | Some 800 channels at every two hours |

**Steps 2 and 3,** my reckoning for 5 new videos a day and 1,000 devices that each follow everyone:

| Limit (free plan) | Allowed | Used | Reached at |
|---|---|---|---|
| Processor time | 10 ms a run | 15 messages: about 7 ms here | A smaller batch if Cloudflare's are slower |
| D1 rows read | 5 million a day | About 10,000 to send | Not before the requests |
| D1 rows written | 100,000 a day | About 20 for a device that signs up | About 5,000 sign-ups in one day |
| [Queue operations](https://developers.cloudflare.com/changelog/post/2026-02-04-queues-free-plan/) | 10,000 a day, three a message | 1,005 | About 50,000 notifications a day |

So with 5 new videos a day there is room for about **10,000 devices that follow everyone**, and more where they follow a few. For [KV](https://developers.cloudflare.com/kv/platform/limits/), which isn't used: 100,000 reads, 1,000 writes, [1,000 deletes and 1,000 lists](https://developers.cloudflare.com/workers/platform/pricing/).

**Anyone can use up the requests.** 100,000 requests to a public address are easily made by one ill-meaning visitor. The site doesn't depend on it, so the harm is a day without live videos.

## 6. What it does to the site

**Step 1, measured** (gzip): 1.4 to 1.8 KB more JavaScript on the Dawah pages and 3.8 KB at home, whose four videos are now chosen in the browser; the reader, Hadith, Reciters and Library pages 56 to 70 bytes, though they never ask (a shared file grew). The reader has the least room: 202,483 of the 204,800 bytes allowed. One file more in the site. Sizes of every page: roadmap, progress log.

**Step 3, estimates:**

| Part | Where | Size |
|---|---|---|
| "Notify me": permission, address, sending the list | Loaded when pressed | About 2 KB, in a file of its own |
| The Service Worker | Fetched only once notifications are turned on | About 1 KB, not part of any page |
| Reader, Hadith, Reciters, Library | | 0 bytes. One line of HTML names the manifest |

The Service Worker would only show notifications: it doesn't touch the pages' loading, so it can't break or slow them. A site can have one, so offline use (Phase 10) must be added to the same file. About 6 more files: the Service Worker, a manifest a language, icons. The app's icon needs the owner's approval; it could be drawn from the present `icon.svg`.

**To change with step 3, if it is approved:** `CLAUDE.md` ("There are no push notifications", "Nothing of it is kept about a visitor"), the spec's privacy words, the About page, and the page's own "Suhuf doesn't send notifications".

## 7. Privacy

**Step 1 keeps nothing about a visitor** (section 1). What follows is step 3.

**What the Worker would keep, only for someone who turns notifications on:** the device's push address and two public keys, the ids of whom they follow, the language, whether Shorts are hidden, and the day it was made and last changed. No name, e-mail, account or IP address, and no record of what was read, played or opened. Logs are off.

**What that means:**
- A push address belongs to one browser on one device. With a list of followed scholars it says something about a person's beliefs, which European law (GDPR, Article 9) protects specially. So: a clear sentence before the press, as little as possible, and deletion that really deletes. I'm not a lawyer; if this matters where Suhuf's visitors are, ask one.
- Apple, Google, Mozilla or Microsoft carry the message. They see that Suhuf sent something to that device and when, not what: the content is encrypted.
- Cloudflare sees visits to the Worker as it already will for the site.
- **Deleted:** at once when turned off; when the push service says the device is gone; and after a year without opening Dawah.
- Without notifications, nothing changes: follows stay on the device, and asking for the live videos sends nothing about the visitor (their IP address reaches Cloudflare, as with any page).

**YouTube's rules for its API** ask for a [privacy policy](https://developers.google.com/youtube/terms/developer-policies) that says what is kept. The About page's paragraph covers step 1; step 3 would need a page of its own.

**Keeping it from misuse:** addresses are accepted only for the known push services, so the Worker can't be made to send elsewhere; a limit on size, on follows a device and on devices in all; and a first message, "Notifications are on", which also shows that the address works. Cloudflare has a rate limiter for Workers; whether the Free plan includes it is to be checked.

## 8. Tested, and not

**Step 1, tested here (2026-12-22):** the Worker itself, bundled as for Cloudflare, in Cloudflare's own local runtime with a real D1 database and a made-up YouTube (`tests/live-worker.test.ts`): looks, premieres, deleted and private videos, faults, refusals, hiding, who may read it. The pages with a made-up Worker, a silent one and none (`e2e/dawah.spec.ts`), and once with the real Worker running beside the built site, in a browser that took it for `https://suhuff.vercel.app`: new videos at the top of the feed, at home and on the scholar's page; another site's page refused. The commands of section 2 against a stand-in for Cloudflare.

**Not possible here:** Cloudflare itself, the owner's key, and real uploads. The first look after section 2 shows whether it works; `/status` says what doesn't.

**Steps 2 and 3, not verified:** how long the hub's subscriptions last and how reliably it calls; encryption's cost on Cloudflare's processors; the free plan's rate limiter; the real push services and a real iPhone.

## 9. Decided, and to decide

| | |
|---|---|
| Build step 1; `wrangler`; D1 instead of KV | **Approved,** 2026-12-22 |
| New videos show without the owner's look first; each can be hidden afterwards | **Approved,** 2026-12-22 |
| Step 2: WebSub, or simply a look every 5 minutes | Open. My recommendation: use step 1 for a week or two first; then a more frequent look, if two hours feel long |
| Step 3: notifications, and with them push addresses and follow lists on a server (section 7) | Open. After the phone test, and with a privacy page |

## Sources

Looked up 2026-12-22. Cloudflare: [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/), [Wrangler's settings](https://developers.cloudflare.com/workers/wrangler/configuration/), [Wrangler's D1 commands](https://developers.cloudflare.com/workers/wrangler/commands/d1/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [pricing](https://developers.cloudflare.com/workers/platform/pricing/), [KV limits](https://developers.cloudflare.com/kv/platform/limits/), [how KV works](https://developers.cloudflare.com/kv/concepts/how-kv-works/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [Queues limits](https://developers.cloudflare.com/queues/platform/limits/), [Queues on the Free plan](https://developers.cloudflare.com/changelog/post/2026-02-04-queues-free-plan/), [Pages and Workers compared](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/), [rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/). YouTube: [push notifications](https://developers.google.com/youtube/v3/guides/push_notifications), [developer policies](https://developers.google.com/youtube/terms/developer-policies), [Shorts up to three minutes](https://support.google.com/youtube/answer/15424877?hl=en). [WebSub](https://www.w3.org/TR/websub/). Apple: [Web Push on iOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), [declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/), [separate storage on the Home Screen](https://bugs.webkit.org/show_bug.cgi?id=181849).
