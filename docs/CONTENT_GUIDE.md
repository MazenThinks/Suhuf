# Content guide: the Dawah section

For the owner. Everything here is done by editing files in `content/dawah/` (on GitHub, or on your computer), never by changing a component. `pnpm build` checks what you wrote and says, in words, which file and entry is wrong.

| File | Who writes it | What it holds |
|---|---|---|
| `scholars.json` | you | The scholars, in the order shown, each with all their channels |
| `shows.json` | you | Podcasts and shows with their own name, each with its hosts (one or several) |
| `playlists.json` | you | What a playlist is: a book explanation, a podcast, or just a playlist |
| `videos.json` | you | Exceptions for single videos: hide one, add a guest, an English title |
| `catalog/*.json` | `pnpm content:dawah` | What YouTube says: one file a channel. **Never edit these by hand** |

What you choose is *who* is on Suhuf: every public video of a channel you list appears, and new ones come with each refresh. To leave one out, hide it in `videos.json`.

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
- `channels`: every channel that is theirs alone. They are merged into one page. The id begins with `UC`: on YouTube, open the channel, *About* (or *more*), *Share channel*, *Copy channel ID*. A channel shared with others is a show (below), not theirs.
- `bio`: your own words, or `null` (nothing is shown). Never machine-written.

Then read the channels: run the **Dawah refresh** workflow on GitHub (*Actions*, *Dawah refresh*, *Run workflow*), or `pnpm content:dawah` on your computer.

## Add a show with several hosts

The same episodes then appear on each host's page, beside what is theirs alone. For example, for the Waie podcast with Mohamed Amer and Sherif Ali, first add both to `scholars.json` with their own channels, then in `shows.json`:

```json
{
  "id": "waie",
  "title": { "ar": "وعي", "en": null },
  "kind": "podcast",
  "hosts": ["mohamed-amer", "sherif-ali"],
  "channels": [{ "id": "UC…", "handle": null }],
  "playlists": []
}
```

- `hosts`: ids from `scholars.json`, as many as there are.
- `channels`: the show's own channels. If it has none and lives in a playlist on somebody's channel, leave `channels` empty and give the playlist in `playlists` (`"PL…"`, from the playlist's address after `list=`). Both may be used.
- A podcast a scholar does alone needs no show: tag its playlist (below).
- `titles`: for a series that has no playlist here, words its videos' titles share (`["شرح منظومة الآداب للحجاوي"]`). Every video on its hosts' channels whose title holds them belongs to it, new ones too. Marks and letter variants don't matter; keep it long enough to mean nothing else.
- `kind`: `podcast` or `book-explanation`; a book explanation can name its `book`.

The two there now, both Amgad Samir's book explanations, are gathered by `titles`. Once a key has brought in the channel's playlists, put the playlist's id in `playlists` and empty `titles`, or remove the show and tag the playlist.

(Check the names, the spelling and the channel before adding it: this is an example, nothing here has been verified.)

## Say what a playlist is

Playlists come by themselves, as plain playlists. In `playlists.json`, by the playlist's id:

```json
"playlists": {
  "PL…": { "kind": "book-explanation", "book": { "ar": "اسم الكتاب", "en": null } },
  "PL…": { "kind": "podcast" },
  "PL…": { "hidden": true }
}
```

- `kind`: `book-explanation`, `podcast` or `playlist`. The refresh names the playlists whose titles look like one of the first two, but never tags them: that is yours to say.
- Optional: `book` (the book's name), `title.en` (an English title you wrote), `scholars` (guests, by id), `hidden`.

A video says which playlist it belongs to by itself. In several, the one that says most is named first: a book explanation, then a podcast, then a playlist.

## One video

In `videos.json`, by its id (after `v=` in its address): `{ "hidden": true }`, `{ "scholars": ["guest-id"] }`, `{ "kind": "podcast" }` or `{ "title": { "en": "…" } }`.

## New videos

The **Dawah refresh** workflow (`.github/workflows/dawah-refresh.yml`) reads the channels every six hours and, when something has changed, opens or updates one pull request, "Dawah: 3 new videos", which lists what came, what went, what was renamed and which playlists are new. **Merging it publishes them.** Closing it publishes nothing.

Set it up once, on GitHub, in the repository's *Settings*:

1. *Actions*, *General*, *Workflow permissions*: tick **Allow GitHub Actions to create and approve pull requests** (off by default). Without it the new videos wait on the branch `dawah/refresh` and the run fails, saying so.
2. Recommended: a free YouTube key, so that everything is read and not only each channel's latest 15 videos. In the [Google Cloud console](https://console.cloud.google.com/): a project, *APIs & Services*, enable **YouTube Data API v3**, *Credentials*, *Create API key*, and restrict the key to that API. No card is needed. Then in GitHub: *Secrets and variables*, *Actions*, *New repository secret*, name `YOUTUBE_API_KEY`. Never put it in a file or a message.
3. Optional: to publish new videos without looking first, a repository *variable* `DAWAH_AUTO_PUBLISH` with the value `true`. They then go straight to the site; you can still hide one afterwards.

What it can't do:

| | Without a key (feeds) | With a key (API) |
|---|---|---|
| Videos | the latest 15 of each channel; older ones already known stay | all |
| Playlists | only those already known or tagged by you, their latest 15 | all |
| Lengths | no | yes |
| A video deleted on YouTube | stays until you hide it | goes |
| Daily limit | none published | 10,000 units; two large channels take a few hundred a run |

- GitHub may start a scheduled run late, and turns the schedule off after 60 days without a commit to the repository. It emails first; the *Actions* page turns it on again.
- What the API gave may be kept 30 days without being read again (YouTube's rule). The refresh renews it every two weeks at most; if it stops, `pnpm build` warns from the 25th day.
- Suhuf has no server, so it can't send anyone a notification. Visitors get a mark on "Dawah" in the menu, a feed for a feed reader (`/feeds/dawah.xml`, and one for each scholar), and YouTube's own bell.

## The site's address

Once Suhuf has its address, put it in `content/site.json` (`"url": "https://…"`, no slash at the end): the feeds then link to Suhuf's pages. Until then they link to YouTube.
