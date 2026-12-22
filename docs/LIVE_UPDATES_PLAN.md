# Live updates and phone notifications: the plan

**Status: proposed 2026-12-22; paused by the owner the same day, until the project has been put online and tried on a real phone (`DEPLOYMENT.md`). Nothing here is approved or built.** No Worker, no Service Worker, no manifest and no "Notify me" button is in the code. What is built is the part of the site they plug into (section 5).

What the owner asked for: new videos on the Dawah pages minutes after they are uploaded, without rebuilding 4,900 files; and notifications on phones, for the channels a visitor follows, at no cost.

## 1. In short

- **One small program on Cloudflare (a Worker), one database (D1), one queue.** Beside the static site, never in front of it. If it is down, over its daily limit or deleted, Suhuf is exactly what it is today.
- **It learns of an upload in two ways:** YouTube tells it (WebSub, usually within moments), and it asks YouTube's API every half hour for what was missed.
- **It answers one small question,** "what is new?", about 2 KB. The Dawah pages put the answer into the library they already have.
- **It sends notifications** to those who turned them on, for the channels they follow. This is the first time Suhuf would keep anything about a visitor on a server (section 7).
- **KV isn't needed.** The request named it as an example; section 3 says why one database does the whole job better.
- **Cost: nothing,** within free limits that leave a lot of room (section 4). The Workers Free plan has no charge to run up: a limit reached means an error until the next day, not a bill.

## 2. How it works

```
YouTube ──(WebSub: "there is something new on this channel")──► Worker ──► D1: videos, leases,
   ▲                                                              │  ▲        subscriptions
   └──(API: its length, shape; every 30 min: "what did I miss?")──┘  │
                                                                  │  └── Queue: 15 phones at a time
  Dawah pages ◄──(GET /latest.json, about 2 KB)───────────────────┤            │
  Visitor's phone ◄── Apple, Google, Mozilla or Microsoft's push service ◄─────┘
```

### 2.1 Hearing of an upload

1. **Subscribing.** For each channel in `scholars.json` and `shows.json`, the Worker asks Google's hub (`pubsubhubbub.appspot.com`) to be told of the channel's feed. The hub checks with a question to the Worker's address, which answers only for channels it asked about.
2. **Renewing.** A subscription ends by itself, silently. Google doesn't document after how long; others report five days. The hub names the length when it confirms, the Worker keeps it, and the half-hourly run renews any with under two days left.
3. **A notice** carries a video's id, channel, title and date. It is believed only if it is signed with the secret the Worker gave the hub (HMAC); anything else is ignored. The same notice comes again when a title is changed: a known video only has its title brought up to date.
4. **Looking it up.** One API request (`videos.list`, 1 unit) gives length, shape, whether it may be embedded and whether it is public. A premiere waits until it is out. If the API doesn't answer, the video is shown without a length, and the next run fills it in.
5. **What was missed.** Every 30 minutes the Worker asks the API for each channel's latest five (1 unit a channel). This run also renews subscriptions, releases premieres, takes out videos that were deleted or made private, and deletes what is over 30 days old.

*Worth knowing:* step 5 alone, every 5 minutes, would find everything within 5 minutes, with no hub, no renewing and no signatures: 9 channels × 288 = 2,592 of the 10,000 free units a day, enough for about 30 channels. So I would build step 5 first and WebSub second. Each works without the other.

### 2.2 The live feed

- `GET /latest.json?since=2026-12-22` gives what was uploaded since the day the site was built, in the shape `/data/dawah/updates.json` already has (`DawahUpdates` in `lib/dawah/model.ts`). Thirty videos are 1,904 bytes gzip today. The day is the same for every visitor, so the answer is kept ready as one row in the database, and browsers may keep it for a minute.
- **On the page.** The hub, the scholars' pages and the home page's four videos ask for it once they are open. `withArrivals` (built, tested) puts each video in its place by date, with its scholar, show and "New" mark. If the reader hasn't scrolled or pressed anything yet, they simply appear; otherwise they wait behind "Show N new videos" (built), so nothing moves under the reader.
- **A video's own page** looks here when the site's files don't have it yet, so a link in a notification works at once.
- **Playlists and book explanations.** The live feed knows a show by its channel. Whether a video belongs to a playlist or a book explanation is known after the next build, as today.
- **The rest of the site doesn't ask.** Quran, Hadith and Reciters pages send nothing to the Worker.
- The catalogs stay the library. Exports and `pnpm content:dawah-check` go on as they are; what they bring in is simply already known. **The site must be built with new catalogs at least every 30 days:** YouTube's rules let the Worker keep what the API gave no longer, so a video would leave the live feed before the site has it.

### 2.3 Notifications

1. **Turning them on.** "Notify me" on the Dawah page and beside Follow, shown only where the browser can do it. A press asks for permission, never before. The device then gets an address from its maker's push service, and sends the Worker that address, its two public keys, whom it follows, its language and whether it hides Shorts.
2. **Changing.** Follow or unfollow someone and the list is sent again. Turning it off deletes everything about the device at once.
3. **Sending.** A new video goes into the queue. Each step takes the next 15 devices that follow its channel or its scholar, encrypts a message for each (required by Web Push) and sends it, then queues the next 15.
4. **What it says.** The scholar's name, the video's title as the channel wrote it, and a link to its page on Suhuf. A video sent twice replaces itself rather than showing twice.
5. **Cleaning up.** A device whose push service answers "gone" (404 or 410) is deleted.
6. **Not sent:** Shorts to those who hide them, a channel's older videos found late, and anything over a day old.

**The follow list is ready for this.** It is one list of scholar and channel ids (`lib/dawah/follows.ts`), the same ids the hub and the API use. The Worker keeps the list as it is and matches a video's channel and scholars against it, so a channel added to a scholar later is included without the visitor doing anything.

### 2.4 iPhone and iPad

- Web Push works from iOS 16.4, and **only for a site added to the Home Screen**: in Safari, Share, "Add to Home Screen", then open Suhuf from its icon and press "Notify me" there. In a Safari tab the page would show these steps instead of a button that can't work.
- **An app on the Home Screen has its own storage.** Follows, My Library and settings from Safari aren't there. The steps say so; My Library's backup file carries the library over, follows are chosen again.
- Android and computers need none of this: Chrome, Edge and Firefox do it in a normal tab, Safari on a Mac too.
- Messages would be written so that iOS 18.4 and later can show them without running any of our code ("declarative" Web Push); older ones and other browsers use the Service Worker.

## 3. Why these pieces

| Choice | Instead of | Because |
|---|---|---|
| A Worker | Pages Functions | Functions can't run on a schedule, and renewing and catching up need one. They count against the same limits anyway |
| A Worker beside the site | Serving the whole site from one Worker | A mistake or a used-up limit can't reach the Quran pages. (Cloudflare now recommends Workers for new sites too; hosting is a separate decision) |
| D1 | KV | "Everyone who follows this channel" is one question to a database. KV can't ask it: it would mean reading through all keys, with 1,000 list requests, 1,000 writes and 1,000 deletes a day, and changes that take a minute or more to be seen everywhere |
| D1 for the live feed too | KV beside D1 | A second store with a copy of the same thing. If D1 proves slow for far-away visitors, KV can be put in front of it later without changing the page |
| A queue | Sending all at once | A free Worker gets 10 ms of processor time and 50 outgoing requests a run. Encrypting one message took 0.43 ms and signing 0.06 ms on this machine: about 15 a run is safe. **To be measured on Cloudflare first**; the number is a setting |
| Our own encryption code (some 60 lines of the browser's standard crypto) | A push library | No dependency, and it is tested against the standard's own published example |

**New dependency, for approval:** `wrangler`, Cloudflare's own command-line tool, for development only. Nothing is added to the site.

## 4. Free limits, and how much is used

Looked up 2026-12-22. "Used" is my reckoning for 9 channels, 5 new videos a day and 1,000 devices that each follow everyone.

| Limit (free plan) | Allowed a day | Used | Reached at |
|---|---|---|---|
| [Worker requests](https://developers.cloudflare.com/workers/platform/limits/) | 100,000 | One a visit to a Dawah page, plus a few hundred | About 99,000 Dawah visits a day |
| Worker processor time | 10 ms a run | 15 messages: about 7 ms here | A smaller batch if Cloudflare's are slower |
| [Outgoing requests](https://developers.cloudflare.com/changelog/post/2026-02-11-subrequests-limit/) | 50 a run | 15 to 20 | About 45 channels in one half-hourly run; then in two halves |
| Scheduled runs | 5 schedules an account | 1 | Not reached |
| [D1](https://developers.cloudflare.com/d1/platform/limits/) rows read | 5 million | About 10,000 to send, and one or two a visit | Not before the requests |
| D1 rows written | 100,000 | Under 1,000, plus about 20 for a device that signs up | About 5,000 sign-ups in one day |
| D1 size | 500 MB a database | Under 2 MB | Not reached |
| [Queue operations](https://developers.cloudflare.com/changelog/post/2026-02-04-queues-free-plan/) | 10,000, three a message | 1,005 | About 50,000 notifications a day |
| [YouTube API](https://developers.google.com/youtube/v3/determine_quota_cost) | 10,000 units | About 450 | About 200 channels at every half hour |

So with 5 new videos a day there is room for about **10,000 devices that follow everyone**, and more where they follow a few. Past a limit, the live feed or the notifications stop until midnight UTC, and the site goes on as today. For [KV](https://developers.cloudflare.com/kv/platform/limits/), which isn't used: 100,000 reads, 1,000 writes, [1,000 deletes and 1,000 lists](https://developers.cloudflare.com/workers/platform/pricing/).

**Anyone can use up the requests.** 100,000 requests to a public address are easily made by one ill-meaning visitor. The site doesn't depend on it, so the harm is a day without live updates.

## 5. What is already in place (2026-12-22)

| Built | For |
|---|---|
| `Arrival` and `DawahUpdates` (`lib/dawah/model.ts`) | What the Worker will answer; the site publishes the same shape itself |
| `withArrivals` (`lib/dawah/arrivals.ts`) | Joins it with the library |
| "Show N new videos" (`components/dawah/feed.tsx`) | Works today, from the site's own `updates.json`, for a tab left open over a new build |
| The follow list (`lib/dawah/follows.ts`, `suhuf.dawah` on the device) | Whom to be notified of |
| `videoFromApi`, `secondsOf`, `parseFeed` (`scripts/dawah-catalog.mjs`) | Reading YouTube's answers; the Worker would use the same code |

## 6. What it does to the site

**JavaScript.** Today's reader pages hold 202,418 of the 204,800 bytes allowed.

| Part | Where | Size (estimates, to be measured) |
|---|---|---|
| Asking for the live feed and joining it | Hub, scholars, a video, home | About 0.5 KB; those pages have 21 KB or more to spare |
| "Notify me": permission, address, sending the list | Loaded when pressed | About 2 KB, in a file of its own |
| The Service Worker | Fetched only once notifications are turned on | About 1 KB, not part of any page |
| Reader, Hadith, Reciters, Library | | **0 bytes.** One line of HTML names the manifest |

The Service Worker would only show notifications: it doesn't touch the pages' loading, so it can't break or slow them. A site can have one, so offline use (Phase 10) must be added to the same file.

**Files.** About 6 more: the Service Worker, a manifest a language, icons. The app's icon needs the owner's approval; it could be drawn from the present `icon.svg`.

**`CLAUDE.md` and the other documents.** To change only if this is approved, in the same commit as the code:

| Says now | Would say |
|---|---|
| "Zero recurring cost… hosting" | Unchanged. The limits above move into the architecture, as it asks, with today's site as the fallback |
| "Don't add a backend. If one seems necessary, raise it first." | "The one backend is `worker/` (live updates and notifications). Nothing else goes into it without the owner, and every page must work without it" |
| "What is new, without a server… There are no push notifications" | How the live feed and notifications work, and that they add to the marks, feeds and YouTube's bell |
| "New videos wait for the owner to commit" | "A new video shows at once; the owner can hide it" (**decision 2, below**) |
| "No page asks YouTube for anything before that [Play]" | Unchanged: the Worker asks, not the page |
| Privacy (spec, About page): everything stays on the device | Everything, except what someone who turns notifications on sends (section 7), in plain words, before they press |
| The page's own "Suhuf has no server, so it can't send you notifications" | Replaced |

## 7. Privacy

**What the Worker would keep, only for someone who turns notifications on:** the device's push address and two public keys, the ids of whom they follow, the language, whether Shorts are hidden, and the day it was made and last changed. No name, e-mail, account or IP address, and no record of what was read, played or opened. Logs are off.

**What that means:**
- A push address belongs to one browser on one device. With a list of followed scholars it says something about a person's beliefs, which European law (GDPR, Article 9) protects specially. So: a clear sentence before the press, as little as possible, and deletion that really deletes. I'm not a lawyer; if this matters where Suhuf's visitors are, ask one.
- Apple, Google, Mozilla or Microsoft carry the message. They see that Suhuf sent something to that device and when, not what: the content is encrypted.
- Cloudflare sees visits to the Worker as it already will for the site.
- **Deleted:** at once when turned off; when the push service says the device is gone; and after a year without opening Dawah.
- Without notifications, nothing changes: follows stay on the device, and asking for the live feed sends nothing about the visitor (their IP address reaches Cloudflare, as with any page).

**YouTube's rules for its API:** what it gives is kept 30 days at most (section 2.1), and the site needs a [privacy policy](https://developers.google.com/youtube/terms/developer-policies) that says what is kept. Suhuf has none yet beyond the About page.

**Keeping it from misuse:** addresses are accepted only for the known push services, so the Worker can't be made to send elsewhere; a limit on size, on follows a device and on devices in all; and a first message, "Notifications are on", which also shows that the address works. Cloudflare has a rate limiter for Workers; whether the Free plan includes it is to be checked.

## 8. Setting it up

For when the code exists. You do the steps with an account or a key; I never need to see one. Commands run in the project's folder.

1. **First, the site itself online over HTTPS** (Cloudflare Pages; roadmap, Phase 11). Notifications don't work without it.
2. **The YouTube key:** the free one described in the [content guide](CONTENT_GUIDE.md#without-an-export), limited to *YouTube Data API v3*.
3. Sign in to Cloudflare (a free account):

   ```bash
   pnpm exec wrangler login
   ```

4. Make the database, and put the `database_id` it prints into `worker/wrangler.jsonc`:

   ```bash
   pnpm exec wrangler d1 create suhuf-live
   ```

5. Make the queue:

   ```bash
   pnpm exec wrangler queues create suhuf-push
   ```

6. Make the database's tables:

   ```bash
   pnpm exec wrangler d1 migrations apply suhuf-live --remote --config worker/wrangler.jsonc
   ```

7. Make the notification keys. It writes the public one into `content/site.json` and hands the private one, and the secret for YouTube's hub, straight to Cloudflare. *Never change them later: every device would have to turn notifications on again.*

   ```bash
   pnpm live:keys
   ```

8. The YouTube key, typed into the terminal when asked, never into a file or a message:

   ```bash
   pnpm exec wrangler secret put YOUTUBE_API_KEY --config worker/wrangler.jsonc
   ```

9. Put the Worker online. It prints its address (`https://suhuf-live.….workers.dev`):

   ```bash
   pnpm exec wrangler deploy --config worker/wrangler.jsonc
   ```

10. Put that address into `content/site.json` as `"live"`, commit and push. **This line is the switch:** without it the site doesn't know of the Worker, and shows no "Notify me".
11. Open the Worker's address with `/status` at the end: each channel with its last look and the day its subscription ends.

**Afterwards.** A new scholar or channel: step 9 again after editing the files. A video that shouldn't be shown: `pnpm live:hide <id>`, at once, and `videos.json` as today. **To go back:** remove `"live"` and push; `wrangler delete` removes the Worker, and deleting the database removes every subscription.

`pnpm live:keys` and `pnpm live:hide` are part of what would be written.

## 9. Order of work

| Step | What | Shown to visitors |
|---|---|---|
| 1 | Worker with the half-hourly look and `/latest.json`; the pages join it | New videos within half an hour |
| 2 | WebSub: subscribe, check, renew | Within moments |
| 3 | Manifest, icon, Service Worker, "Notify me", sending, privacy words | Notifications |

Each step can be the last. Step 1 needs no Service Worker and keeps nothing about anyone.

**Tests.** On this machine: every part of the Worker, in Cloudflare's local simulator; signatures and encryption against the standards' published examples; the pages with a made-up Worker, a slow one and none at all. **Not possible here:** the real hub, the real push services and a real iPhone. Those need the site online and your hands: one upload seen through, one Android phone, one iPhone.

**Not verified yet:** how long the hub's subscriptions last and how reliably it calls; encryption's cost on Cloudflare's processors; the free plan's rate limiter; whether Cloudflare asks for a card at any of these steps (if it does, stop and tell me: nothing here should need one).

## 10. For the owner to decide

1. **Build it?** My recommendation: step 1 as soon as the site is online, then 2, then 3. All three wait for hosting and the YouTube key.
2. **New videos without your look.** Today nothing appears until you commit it. Live means a chosen channel's upload shows at once, and you hide what you don't want. My recommendation: yes, since you chose the channels, and `pnpm live:hide` is quick.
3. **Keeping push addresses and follow lists on a server** (section 7), for those who ask for notifications.
4. **`wrangler`** as a development dependency.
5. **D1 instead of KV** (section 3).

## Sources

Looked up 2026-12-22. Cloudflare: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [pricing](https://developers.cloudflare.com/workers/platform/pricing/), [KV limits](https://developers.cloudflare.com/kv/platform/limits/), [how KV works](https://developers.cloudflare.com/kv/concepts/how-kv-works/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [Queues limits](https://developers.cloudflare.com/queues/platform/limits/), [Queues on the Free plan](https://developers.cloudflare.com/changelog/post/2026-02-04-queues-free-plan/), [Pages and Workers compared](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/), [rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/). YouTube: [push notifications](https://developers.google.com/youtube/v3/guides/push_notifications), [developer policies](https://developers.google.com/youtube/terms/developer-policies), [Shorts up to three minutes](https://support.google.com/youtube/answer/15424877?hl=en). [WebSub](https://www.w3.org/TR/websub/). Apple: [Web Push on iOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), [declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/), [separate storage on the Home Screen](https://bugs.webkit.org/show_bug.cgi?id=181849).
