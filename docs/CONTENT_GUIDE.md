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

## Bring in a channel's videos

The channels' videos, playlists and lengths come from files you make on your computer and drop into `YouTubeChannelsJSONs/`. Nothing is read from YouTube by itself, on a schedule or during a build.

1. Once: install [Python](https://www.python.org/downloads/), then `pip install -U yt-dlp`.
2. From the project's folder, one command a channel (the quotes matter in PowerShell):

   ```bash
   python youtube_channel_to_json.py "@amgad_samir" --lang ar -o "YouTubeChannelsJSONs/amgad_samir.json"
   ```

   `pnpm content:dawah` lists the channels that have no file yet, each with its command ready to copy.
3. Bring them in:

   ```bash
   pnpm content:dawah
   ```

   It says what came for each channel: how many videos and playlists, what is new, renamed or gone, and which playlists look like a book explanation or a podcast.
4. Commit `content/dawah/catalog/` and push. (`pnpm build` does step 3 too, so a build on your computer always has what you dropped in.)

- **`--lang ar`**: without it YouTube may give the titles translated into English. If three or more known Arabic titles come back that way, the file is refused and the channel keeps what it had.
- **Up to date again:** run the same command over the same file. The dates already in it are kept, so it takes a fraction of the first time. Nobody is told of new videos until you do this.
- **Dates take the longest** (one page a video). Stop with Ctrl+C whenever you like; the next run goes on from there. `--no-dates` leaves them out.
- **An export made before 2026-12-22** has no video lengths: the script didn't write them. Run it once more over the same file.
- The file's name is free; the channel is known by its id inside. With two files of one channel the newest counts.

**Which files are in Git.** The exports aren't (`.gitignore`): they repeat every video in each of its playlists, with links and pictures' addresses Suhuf doesn't use, change completely with every run, and GitHub refuses a file over 100 MB. `content/dawah/catalog/` is: one short line a video, so that a change can be read, and a copy of the project or the hosting builds without your exports. Keep your exports: they hold the dates.

**When a file is missing or not whole**

| | What happens |
|---|---|
| No file for a channel | It keeps what the site has of it. Today that is the latest 15 videos of each, read once from YouTube's feeds on 2026-12-22; the page says that not every video is here |
| A tab or a playlist couldn't be read (`problems` in the file) | What came is added, **nothing is removed**, and the known version of an unread playlist stays. The page says that not every video is here until a whole export comes |
| Dates missing | The videos are shown without a date, after the dated ones, never as "New" |
| Lengths missing | No length is shown. YouTube's list of Shorts never gives them |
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

Then drop the channel's export in and run `pnpm content:dawah` (above).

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

## One video

In `videos.json`, by its id (after `v=` in its address): `{ "hidden": true }`, `{ "scholars": ["guest-id"] }`, `{ "kind": "podcast" }` or `{ "title": { "en": "…" } }`.

## New videos

They come when you export a channel again (above). Suhuf no longer looks by itself: the workflow that read the channels every six hours was removed on 2026-12-22, when the exports took its place.

Suhuf has no server, so it can't send anyone a notification. Visitors get a mark on "Dawah" in the menu, a feed for a feed reader (`/feeds/dawah.xml`, and one for each scholar), and YouTube's own bell; the page says that videos are added by hand. "New" is what an export brought that was published since a week before the last reading; a channel's older videos, found late, aren't marked.

## Without an export

`pnpm content:dawah-feeds` reads the channels from YouTube directly into the same catalogs, by hand, whenever you want:

| | Without a key (YouTube's public feeds) | With a key (YouTube Data API) |
|---|---|---|
| Videos | the latest 15 of each channel; those already known stay | all |
| Playlists | only those already known or tagged by you, their latest 15 | all |
| Lengths | no; known ones stay | yes |
| A video deleted on YouTube | stays until you hide it, or a whole export comes | goes |
| Daily limit | none published | 10,000 units; two large channels take a few hundred a run |

The key is free: in the [Google Cloud console](https://console.cloud.google.com/), a project, *APIs & Services*, enable **YouTube Data API v3**, *Credentials*, *Create API key*, and restrict the key to that API. No card is needed. Set it as the environment variable `YOUTUBE_API_KEY` before the command; never put it in a file that is committed, or in a message. What the API gave may be kept 30 days without being read again (YouTube's rule): `pnpm build` warns from the 25th day.

## The site's address

Once Suhuf has its address, put it in `content/site.json` (`"url": "https://…"`, no slash at the end): the feeds then link to Suhuf's pages. Until then they link to YouTube.
