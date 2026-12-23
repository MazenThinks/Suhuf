# Content guide: the Dawah section

For the owner. Everything here is done by editing files in `content/dawah/` (on GitHub, or on your computer), never by changing a component. `pnpm build` checks what you wrote and says, in words, which file and entry is wrong.

| File | Who writes it | What it holds |
|---|---|---|
| `scholars.json` | you | The scholars, in the order shown, each with all their channels |
| `shows.json` | you | Podcasts and shows with their own name, each with its hosts (one or several) |
| `playlists.json` | you | What a playlist is: a book explanation, a podcast, or just a playlist |
| `videos.json` | you | Exceptions for single videos: hide one, add a guest, an English title |
| `catalog/*.json` | `pnpm content:dawah` | What YouTube says: one file a channel, made from its export. **Never edit these by hand** |

What you choose is *who* is on Suhuf: every video in the export of a channel you list appears. To leave one out, hide it in `videos.json`.

Once the live videos are on ([how](LIVE_UPDATES_PLAN.md#2-setting-it-up)), a new upload of a channel you list also appears **by itself, within about two hours**. To take one out at once, see [One video](#one-video).

## Bring in the channels' videos, old ones too

Until an export or the API has read a channel, Suhuf has its latest 15 videos only, and its page says so. There are two ways to the whole archive; both write the same catalogs, and both can be used, in any order.

### A. With the free API key: one command, a few minutes

The way YouTube allows, and the one I recommend. It is the same key the live videos need ([how to get it](LIVE_UPDATES_PLAN.md#2-setting-it-up), step 1). In PowerShell, from the project's folder (the key stays in that window):

```powershell
$env:YOUTUBE_API_KEY = "the key"
```

```powershell
pnpm content:dawah-feeds
```

(On a Mac or Linux: `YOUTUBE_API_KEY="the key" pnpm content:dawah-feeds`.) It reads every video, length and playlist of every channel in `scholars.json` and `shows.json`; `--only UC…` reads one. A channel of 2,500 videos takes about 100 of the day's 10,000 free units, and one more for each playlist and for every 50 videos in it. Then go to step 4 below.

### B. With the exports: JSON files made on your computer

1. Once: install [Python](https://www.python.org/downloads/), then `pip install -U yt-dlp`.
2. From the project's folder, every channel, one after the other, each with its whole archive:

   ```bash
   python youtube_channel_to_json.py --all
   ```

   It knows the channels from `scholars.json` and `shows.json`, asks for the Arabic titles, and writes a file a channel into `YouTubeChannelsJSONs/`. **It may be stopped at any time (Ctrl+C) and run again:** it goes on from there, and passes over channels whose file is whole and less than a day old. The first time is long, since each video's page is opened once for its date: at least a second a video, so an hour or more for a few thousand. If YouTube stops answering, it says so and ends; run the same command again an hour later.

   One channel alone (the quotes matter in PowerShell):

   ```bash
   python youtube_channel_to_json.py "@amgad_samir" --lang ar -o "YouTubeChannelsJSONs/amgad_samir.json"
   ```

3. Bring them in:

   ```bash
   pnpm content:dawah
   ```

   It says what came for each channel: how many videos and playlists, what is new, renamed or gone, and which playlists look like a book explanation or a podcast. It also lists the channels that have no file yet, each with its command.
4. Look through the change, then publish it:

   ```bash
   git add content/dawah/catalog
   ```

   ```bash
   git commit -m "Dawah: the channels' whole archives"
   ```

   ```bash
   git push
   ```

   (`pnpm build` does step 3 too, so a build on your computer always has what you dropped in.) The older videos are then in the feed's end, the search, the playlists and the scholars' pages; none of them is marked "New".

Suhuf's pages and its build never ask YouTube for these lists. Between two readings, a light check on your computer finds the new videos ([New videos](#new-videos), below).

- **`--lang ar`**: without it YouTube may give the titles translated into English. If three or more known Arabic titles come back that way, the file is refused and the channel keeps what it had.
- **Up to date again:** run the same command again, over the same files. The dates already in it, and those the check for new videos brought, aren't read again, so it takes a fraction of the first time.
- **Dates take the longest** (one page a video). Stop with Ctrl+C whenever you like; the next run goes on from there. `--no-dates` leaves them out.
- **An export made before 2026-12-22** has no video lengths: the script didn't write them. Run it once more over the same file.
- The file's name is free; the channel is known by its id inside. With two files of one channel the newest counts.

**Which files are in Git.** The exports aren't (`.gitignore`): they repeat every video in each of its playlists, with links and pictures' addresses Suhuf doesn't use, change completely with every run, and GitHub refuses a file over 100 MB. `content/dawah/catalog/` is: one short line a video, so that a change can be read, and a copy of the project or the hosting builds without your exports. Keep your exports: they hold the dates.

**When a file is missing or not whole**

| | What happens |
|---|---|
| No file for a channel | It keeps what the site has of it. Until the first whole reading that is the latest 15 videos of each, read once from YouTube's feeds on 2026-12-22; the page says that not every video is here |
| A tab or a playlist couldn't be read (`problems` in the file) | What came is added, **nothing is removed**, and the known version of an unread playlist stays. The page says that not every video is here until a whole export comes |
| Dates missing | The videos are shown without a date, after the dated ones, never as "New" |
| Lengths missing | No length is shown. YouTube's list of Shorts never gives them; how a Short is known then: [below](#shorts) |
| The file is cut off, or isn't an export | Named and left alone; the channel keeps what it had |
| Over half of the channel's videos gone | Refused as a likely fault. If it is right: `pnpm content:dawah --accept` |
| A channel that is in neither `scholars.json` nor `shows.json` | Named, with its id, and left out |

By hand, a file that can't be used ends the command with an error. In a build it is only a warning, so an unfinished file never stops the site.

**What is in an export:** the channel's public videos, Shorts and past live streams, and its unlisted videos that stand in one of its public playlists. Another channel's video inside a playlist is left out, unless that channel is on Suhuf too.

**YouTube's terms, for you to weigh.** The script reads YouTube's own pages with `yt-dlp`. [YouTube's terms](https://www.youtube.com/static?gl=US&template=terms) don't allow automated access without its written permission. The way it does allow is its free API: with a key in `YOUTUBE_API_KEY`, `pnpm content:dawah-feeds` reads everything into the same catalogs, playlists and lengths included (see the end of this guide). Suhuf never downloads a video either way.

## Add a scholar

In `scholars.json`, one entry:

```json
{
  "id": "name-in-latin-letters",
  "name": { "ar": "الاسم", "en": "Name" },
  "bio": { "ar": null, "en": null },
  "channels": [
    { "id": "UC…", "handle": "@handle" },
    { "id": "UC…", "handle": null }
  ]
}
```

- `id` becomes the page's address (`/ar/dawah/scholars/name-in-latin-letters/`). Don't change it later.
- `channels`: every channel that is theirs alone. They are merged into one page. The id begins with `UC`: on YouTube, open the channel, *About* (or *more*), *Share channel*, *Copy channel ID*; it is also `channel.id` in an export. A podcast with its own channel is a show (below), not theirs.
- A channel of several speakers that isn't a podcast (إنه القرآن) goes here too, under the channel's name.
- `bio`: your own words, or `null` (nothing is shown). Never machine-written.

They show at once, before their channel is read: last in *Discover*, with a page that says so and has the way to YouTube. Nothing waits for the export, and a missing or broken one stops no build.

Then read the channel, by either way [above](#bring-in-the-channels-videos-old-ones-too): `--all` reads only what has no fresh file yet. If the live videos are on, run `pnpm live:deploy` as well, here and after a new show with a channel of its own: the service at Cloudflare carries its own copy of the list of channels.

## Add a show, or a host to one

The same episodes appear on each host's page, beside what is theirs alone, and count once in the library. Waie is in `shows.json` with Ahmed Amer:

```json
{
  "id": "waie",
  "title": { "ar": "وعي", "en": "Waie" },
  "kind": "podcast",
  "hosts": ["ahmed-amer"],
  "channels": [{ "id": "UC2qcjzOEX3lxE73cyroWdiw", "handle": "@Waie" }],
  "playlists": []
}
```

**To add a co-host later:** add them to `scholars.json` with their own channel (or `"channels": []` if they have none), then their id here: `"hosts": ["ahmed-amer", "sherif-ali"]`. Nothing else changes: every episode is then on their page too. The channels' own descriptions name as hosts, on 2026-12-22, حازم الصديق, أحمد عامر and شريف علي for Waie, and أمير منير, محمد الغليظ and ياسر ممدوح for Eh El Moshkla.

- `hosts`: ids from `scholars.json`, at least one, as many as there are.
- `channels`: the show's own channels. If it has none and lives in a playlist on somebody's channel, leave `channels` empty and give the playlist in `playlists` (`"PL…"`, from the playlist's address after `list=`). Both may be used.
- A podcast a scholar does alone needs no show: tag its playlist (below).
- `titles`: words that a series' videos share in their titles (`["شرح منظومة الآداب للحجاوي"]`). Every video on its hosts' channels whose title holds them belongs to it, new ones too, and so does everything in a playlist whose title holds them: that playlist is then not shown a second time by itself, unless you say something about it in `playlists.json`. Marks and letter variants don't matter; keep it long enough to mean nothing else.
- `kind`: `podcast` or `book-explanation`; a book explanation can name its `book`.

Amgad Samir's two book explanations are gathered by `titles`, so they stay tagged when his exports bring the playlists. If one of his playlists turns out to be the same series under other words, add its id to the show's `playlists`.

## A photo of a scholar or a show

Optional: without one the first letter of the name stands in a circle. Put your own file in `assets/dawah-photos/`, named by the id, such as `amgad-samir.jpg` (the names and the rules are in the README there), then:

```bash
python3 -I scripts/reciter-photos.py --dawah
```

(On Windows `python` instead of `python3`; it needs `pip install pillow` once.) Commit `assets/dawah-photos/`, `public/dawah-photos/` and `content/dawah-photos.json`. The repository is public: only photos you may publish.

## Say what a playlist is

Playlists come by themselves, as plain playlists. In `playlists.json`, by the playlist's id:

```json
"playlists": {
  "PL…": { "kind": "book-explanation", "book": { "ar": "اسم الكتاب", "en": null } },
  "PL…": { "kind": "podcast" },
  "PL…": { "hidden": true }
}
```

- `kind`: `book-explanation`, `podcast` or `playlist`. `pnpm content:dawah` names the new playlists whose titles look like one of the first two, but never tags them: that is yours to say. No import changes this file.
- Optional: `book` (the book's name), `title.en` (an English title you wrote), `scholars` (guests, by id), `hidden`.

A video says which playlist it belongs to by itself. In several, the one that says most is named first: a book explanation, then a podcast, then a playlist.

## What a scholar's page holds

Everything Suhuf has of them, from all their channels, under one search, in tabs: videos, Shorts, book explanations, podcasts and playlists. Once an export or the API has read their channels, that is their whole archive; without one, the latest 15 of each channel, and the page says that not every video is here. Nothing needs to be set: the tabs follow from `shows.json`, `playlists.json` and the catalogs, and a tab with nothing in it isn't shown.

## Shorts

Visitors can hide Shorts from the feed. Suhuf decides what is one, in this order:

1. 60 seconds or less: a Short. Over three minutes: never.
2. Between the two, or **no length known**: a Short if YouTube gave it as vertical (an export's Shorts tab, or the API) or if its title holds `#shorts` or `#short`.
3. No length and neither of those: an ordinary video, until an export or the API brings its length. New videos found by the check without a key are such cases.

## One video

In `videos.json`, by its id (after `v=` in its address): `{ "hidden": true }`, `{ "scholars": ["guest-id"] }`, `{ "kind": "podcast" }` or `{ "title": { "en": "…" } }`.

**Out at once,** if it came by itself (the live videos). With its link from YouTube or from Suhuf, signed in to Cloudflare (`pnpm exec wrangler login`):

```bash
pnpm live:hide "https://www.youtube.com/watch?v=XXXXXXXXXXX"
```

It is gone within a minute or two, and `pnpm live:show` with the same link brings it back. The command also prints the line for `videos.json`: add it, commit and push, or the video returns with the library. The other way round, a video hidden in `videos.json` is left out of the live ones too, from the next build on.

## New videos

**With the live videos on,** they show by themselves, and the check below is for bringing them into the library: into playlists and series, the feeds for feed readers, and for good. Do it **about once a month, and commit**: a live video is kept 60 days, then only the library has it. With them off, this check or an export is the only way.

One small question a channel, "what is your newest?", and nothing more of it:

```bash
pnpm content:dawah-check
```

It names each new video with its link, writes it into `content/dawah/catalog/`, and leaves the rest as it was: lengths, playlists, your tags. Look through the change, commit `content/dawah/catalog/` and push: until then the library doesn't have it. It takes under a minute for the nine channels.

- `--dry-run` only says what is new.
- `--every 2h` goes on looking every two hours until you press Ctrl+C or close the window (`1h` to `24h`).
- **On a schedule, on Windows:** once, in a terminal, with your own folder in it (one without spaces in its path):

  ```bash
  schtasks /Create /SC HOURLY /MO 2 /TN "Suhuf new videos" /TR "cmd /c cd /d C:\Projects\Suhuf && pnpm content:dawah-check"
  ```

  It runs while you are signed in. `schtasks /Delete /TN "Suhuf new videos"` ends it. (Written from Microsoft's documentation, not tried on Windows yet.)
- **On a Mac or Linux:** a line in `crontab -e`, such as `17 */2 * * * cd ~/Suhuf && pnpm content:dawah-check`.
- **What it found while nobody watched** is in `YouTubeChannelsJSONs/new-videos.log`, which isn't in Git. The changes wait in `content/dawah/catalog/` until you commit them.
- **What it doesn't see:** a new playlist, a video's place in one, a deleted video, and (without a key) lengths. The next export brings them. A series gathered by `titles` takes its new lessons in at once.
- **A premiere** may be listed before it begins; its page then shows YouTube's own countdown. With a key, only once it is out.

**Its limits, and what it does about them**

| | Without a key: the channel's public feed | With a key: the YouTube Data API |
|---|---|---|
| Each look | 1 request a channel, about 2 KB: its latest 15 | 1 unit a channel: its latest 50, and 1 more where some are new, for their lengths |
| A day at every 2 hours, nine channels | 108 requests | about 110 of the 10,000 free units |
| Allowed | YouTube gives the feeds but publishes no limit for them, and its [robots.txt](https://www.youtube.com/robots.txt) closes them to automated readers | yes |
| Known trouble | by [users' reports](https://discuss.ai.google.dev/t/youtube-rss-feed-endpoint-returns-404-errors/113379), "not found" for hours at a time for channels that are there | the day's units used up; they come back at midnight, Pacific time |

- Five seconds between channels, never two at a time. YouTube renews a feed every 15 minutes, so looking more often than hourly finds little: `--every` refuses less than an hour.
- A channel that doesn't answer is tried once more after ten seconds, then named and left as it is. After three in a row the look ends: it is the connection, or YouTube.
- If YouTube says it is too many (429, 403, or the units are used up), everything stops at once and nothing is asked for an hour, then two, four, up to a day, or for as long as YouTube says. The next runs keep to that too, scheduled ones included, and begin with the channel that was refused.
- If none of a channel's latest was known (more than 15 new ones since the last look), it says so: there may be more. Export that channel. Until then its page says that not every video is here.

**I recommend the key** for a check that runs by itself: YouTube allows it, and lengths come at once. How to get one is at the end of the next section; the check uses it as soon as `YOUTUBE_API_KEY` is set.

**With the exports.** The two can run in any order. An export in the folder is brought in again by every build; what a later look found stays all the same.

Suhuf sends no notifications: that would need a server that keeps each visitor's address (planned, not approved: `LIVE_UPDATES_PLAN.md`). Visitors can follow scholars and channels (kept on their device) and get a mark on "Dawah" in the menu, a feed for a feed reader (`/feeds/dawah.xml`, and one for each scholar), and YouTube's own bell; the page says how new videos come. "New" is what came with a look or an export and was published since a week before the reading before it; a channel's older videos, found late, aren't marked.

## Without an export

`pnpm content:dawah-feeds` reads the channels from YouTube directly into the same catalogs, by hand. With a key it takes an export's place; it is a long reading, not one for every two hours:

| | Without a key (YouTube's public feeds) | With a key (YouTube Data API) |
|---|---|---|
| Videos | the latest 15 of each channel; those already known stay | all |
| Playlists | only those already known or tagged by you, their latest 15 | all |
| Lengths | no; known ones stay | yes |
| A video deleted on YouTube | stays until you hide it, or a whole export comes | goes |
| Daily limit | none published | 10,000 units; two large channels take a few hundred a run |
| At most | | 20,000 videos a channel, YouTube's own limit |

The key is free: in the [Google Cloud console](https://console.cloud.google.com/), a project, *APIs & Services*, enable **YouTube Data API v3**, *Credentials*, *Create API key*, and restrict the key to that API. No card is needed. Set it as the environment variable `YOUTUBE_API_KEY` (on Windows once: `setx YOUTUBE_API_KEY "the key"`, then open a new terminal); never put it in a file that is committed, or in a message. What the API gave may be kept 30 days without being read again (YouTube's rule): `pnpm build` warns from the 25th day, and `pnpm content:dawah-feeds` reads it all again; the light check doesn't, since it asks for the newest alone.

## The site's address

Once Suhuf has its address, put it in `content/site.json` (`"url": "https://…"`, no slash at the end): the feeds then link to Suhuf's pages. Until then they link to YouTube.

The test site is at https://suhuff.vercel.app ([DEPLOYMENT.md](DEPLOYMENT.md)). `"url"` stays `null` until the address is the final one: feed readers keep the links they were given.

`"live"` in the same file is the address of the live videos' service: `null` turns them off.
