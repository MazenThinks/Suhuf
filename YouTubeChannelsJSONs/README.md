# YouTubeChannelsJSONs

Drop the channels' exports here, the JSON files `youtube_channel_to_json.py` makes, then run:

```bash
pnpm content:dawah
```

It brings them into `content/dawah/catalog/`, which is what the site is built from. **Commit that folder, not this one:** the JSON files here stay on your computer (`.gitignore`), and only this README is in Git.

To make them (once: `pip install -U yt-dlp`), from the project's folder, every channel with its whole archive:

```bash
python youtube_channel_to_json.py --all
```

Stop it with Ctrl+C whenever you like; run again, it goes on from there. One channel alone:

```bash
python youtube_channel_to_json.py "@amgad_samir" --lang ar -o "YouTubeChannelsJSONs/amgad_samir.json"
```

- `--lang ar` matters (`--all` has it): without it YouTube may give the titles translated into English.
- The file's name doesn't matter; the channel is known by its id inside.
- Run the same command again later to bring the channels up to date: it keeps the dates it has.
- `pnpm content:dawah` lists the channels without a file here, each with its command. They keep what the site has of them.

Between two exports, `pnpm content:dawah-check` looks for new videos only, and notes what it found here, in `new-videos.log` (not in Git either).

Everything else (partial files, the check on a schedule, adding a scholar, tagging book explanations): `docs/CONTENT_GUIDE.md`.
