#!/usr/bin/env python3
"""
YouTube channel -> JSON

Give it a channel link, an @handle or a channel ID, and it saves one JSON file with:
  1. "channel"   : basic info about the channel
  2. "videos"    : every video, with title, date, type (video, short or live), length in
                   seconds, thumbnail, embed link and the playlists it is in (or null)
  3. "playlists" : every playlist, with name, description (or null), embed link,
                   and the same details for every video inside it

Setup (one time):   pip install -U yt-dlp
Run:                python youtube_channel_to_json.py https://www.youtube.com/@3blue1brown

No API key needed. Only public information is collected.

Dates are read from each video's own page, one page per video, so they take the longest.
You can stop with Ctrl+C at any time. Run the same command again and it continues from the
dates already in the JSON file. To skip dates, add --no-dates.

Inside the Suhuf project, dates the site already knows (content/dawah/catalog/) are not read
again either: `pnpm content:dawah-check` brings those of new videos.

Every channel of Suhuf's Dawah section, one after the other, each with its whole archive and its
own file in YouTubeChannelsJSONs/ (titles in Arabic, as with --lang ar):

                    python youtube_channel_to_json.py --all

It can be stopped and run again as often as needed: channels whose file is whole and less than a
day old are passed over, and the others go on from the dates they have.
"""

import argparse
import json
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, quote, unquote, urlsplit

try:
    from yt_dlp import YoutubeDL
    from yt_dlp.networking.exceptions import HTTPError, RequestError
    from yt_dlp.utils import DownloadError
except ImportError:
    sys.exit("yt-dlp is missing. Install it with this command, then run the tool again:\n\n"
             f'    "{sys.executable}" -m pip install -U yt-dlp\n')


# Tabs on a channel page. Channels only show the tabs they use, so a missing tab is normal.
VIDEO_TABS = [("videos", "video"), ("shorts", "short"), ("streams", "live")]
PLAYLIST_TABS = ["playlists", "courses", "podcasts", "releases"]

CHANNEL_ID = re.compile(r"UC[\w-]{22}")
PATH_WORDS_NOT_CHANNELS = {
    "watch", "playlist", "shorts", "embed", "live", "feed", "results", "hashtag", "post", "clip", "v",
}


class ToolError(Exception):
    """A problem worth showing to the user as a plain message."""


class RateLimited(Exception):
    """YouTube is refusing requests for now."""


class MissingTab(Exception):
    """The channel does not have this tab."""


# ---------------------------------------------------------------- links

def video_embed(video_id):
    return f"https://www.youtube.com/embed/{video_id}"


def playlist_embed(playlist_id):
    return f"https://www.youtube.com/embed/videoseries?list={playlist_id}"


def thumbnail(video_id):
    return f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"


def channel_base_url(text):
    """Turn whatever the user typed into the channel's base link."""
    text = text.strip().strip("\"'<>")
    if not text:
        raise ToolError("Please give a channel link, an @handle or a channel ID.")

    if CHANNEL_ID.fullmatch(text):
        return f"https://www.youtube.com/channel/{text}"

    looks_like_link = "://" in text or re.match(r"(?:[\w-]+\.)*(?:youtube\.com|youtu\.be)(?:/|$)", text, re.I)
    if not looks_like_link:
        handle = text.lstrip("@")
        if not handle or re.search(r"[\s/?#]", handle):
            raise ToolError(f'"{text}" is not a channel link, @handle or channel ID.')
        return f"https://www.youtube.com/@{quote(handle)}"

    parts = urlsplit(text if "://" in text else "https://" + text)
    host = (parts.hostname or "").lower()
    if host == "youtu.be":
        raise ToolError("That is a link to a video. Please give the link of the channel itself.")
    if host != "youtube.com" and not host.endswith(".youtube.com"):
        raise ToolError(f'"{text}" is not a YouTube link.')

    path = [unquote(p) for p in parts.path.split("/") if p]
    if not path:
        raise ToolError("That link opens YouTube's home page, not a channel.")
    if path[0].lower() in ("channel", "c", "user") and len(path) > 1:
        return f"https://www.youtube.com/{path[0].lower()}/{quote(path[1])}"
    if path[0].lower() in PATH_WORDS_NOT_CHANNELS:
        kind = "playlist" if path[0].lower() == "playlist" else "video or page"
        raise ToolError(f"That is a link to a {kind}. Please give the link of the channel itself.")
    return f"https://www.youtube.com/{quote(path[0], safe='@')}"


# ---------------------------------------------------------------- reading YouTube

class Silent:
    def debug(self, msg): pass
    info = warning = error = debug


class YouTube:
    def __init__(self, delay, lang, attempts=3):
        options = {
            "extract_flat": "in_playlist",   # read the lists only, never open or download videos
            "skip_download": True,
            "quiet": True,
            "logger": Silent(),
            "sleep_interval_requests": delay,
            "extractor_retries": 3,
            "socket_timeout": 30,
        }
        if lang:
            options["extractor_args"] = {"youtube": {"lang": [lang]}}
        self.ydl = YoutubeDL(options)
        self.attempts = attempts
        self.delay = delay

    def read(self, url):
        for attempt in range(1, self.attempts + 1):
            try:
                page = self.ydl.extract_info(url, download=False) or {}
                page["entries"] = [e for e in page.get("entries") or [] if e]
                return page
            except DownloadError as error:
                message = clean_error(error)
                if re.search(r"does not have a .* tab", message):
                    raise MissingTab(message) from None
                permanent = re.search(
                    r"HTTP Error 404|does not exist|terminated|not available|Unsupported language", message, re.I)
                if permanent or attempt == self.attempts:
                    raise ToolError(message) from None
                time.sleep(3 * attempt)


    def read_video_page(self, video_id):
        """Returns (date, type). Either one is None if the page does not say."""
        for attempt in (1, 2):
            try:
                response = self.ydl.urlopen(f"https://www.youtube.com/watch?v={video_id}&hl=en")
                return parse_video_page(response.read().decode("utf-8", "replace"))
            except HTTPError as error:
                if error.status in (403, 429):
                    raise RateLimited from None
            except (RequestError, OSError):
                pass
            if attempt == 1:
                time.sleep(3)
        return None, None


def parse_video_page(html):
    date = None
    for pattern in (r'"publishDate"\s*:\s*"(\d{4}-\d{2}-\d{2})',
                    r'itemprop="datePublished"\s+content="(\d{4}-\d{2}-\d{2})',
                    r'"uploadDate"\s*:\s*"(\d{4}-\d{2}-\d{2})',
                    r'itemprop="uploadDate"\s+content="(\d{4}-\d{2}-\d{2})'):
        match = re.search(pattern, html)
        if match:
            date = match[1]
            break
    else:
        # The date as shown under the video: "Jan 13, 2019", "Streamed live on Jan 13, 2019"
        match = re.search(r'"dateText"\s*:\s*\{"simpleText"\s*:\s*"[^"]*?([A-Z][a-z]{2} \d{1,2}, \d{4})"', html)
        if match:
            date = datetime.strptime(match[1], "%b %d, %Y").strftime("%Y-%m-%d")

    kind = None
    if re.search(r'"isLiveContent"\s*:\s*true', html):
        kind = "live"
    elif re.search(r'"isShortsEligible"\s*:\s*true', html):
        kind = "short"
    elif re.search(r'"isLiveContent"\s*:\s*false', html):
        kind = "video"
    return date, kind


def clean_error(error):
    message = re.sub(r"\x1b\[[0-9;]*m", "", str(error))
    message = re.sub(r"^ERROR:\s*(\[[^\]]+\]\s*)?", "", message)
    return message.split("; please report this issue")[0].split(" (caused by")[0].strip()


def is_unavailable(entry):
    """Private and deleted videos stay in playlists as '[Private video]' / '[Deleted video]'."""
    title = (entry.get("title") or "").strip()
    if not title:
        return True
    return title.startswith("[") and title.endswith("]") and not entry.get("channel_id") and not entry.get("duration")


def playlist_id_of(entry):
    return (parse_qs(urlsplit(entry.get("url") or "").query).get("list") or [None])[0]


def video_type(entry):
    """The type, when a playlist makes it clear. Otherwise None, and the video's own page decides."""
    if "/shorts/" in (entry.get("url") or ""):
        return "short"
    if entry.get("live_status") in ("is_live", "was_live"):
        return "live"
    return None


# ---------------------------------------------------------------- the scraper

def scrape(youtube, text, include_saved=False, say=print):
    base = channel_base_url(text)
    # From before the first page is read: what is published meanwhile is newer than this export
    started = datetime.now(timezone.utc).isoformat(timespec="seconds")
    problems = []
    info = {}

    def read_tab(tab):
        """Returns the tab's entries. A tab the channel does not have gives an empty list."""
        nonlocal info, base
        try:
            page = youtube.read(f"{base}/{tab}")
        except MissingTab:
            return []
        except ToolError as error:
            if not info:   # nothing has loaded yet, so the channel link itself is the problem
                if "404" in str(error):
                    raise ToolError(f"No channel found at {unquote(base)}. Check the link or handle.") from None
                raise ToolError(f"Could not open {unquote(base)}\nYouTube said: {error}") from None
            problems.append(f'The "{tab}" tab could not be read: {error}')
            say(f"  ! could not read the {tab} tab: {error}")
            return []
        if not info:
            info = page
            if page.get("channel_id"):
                base = f"https://www.youtube.com/channel/{page['channel_id']}"
        return page["entries"]

    # --- 1. all videos
    say(f"Reading {unquote(base)}")
    videos = {}

    def add_video(entry, kind):
        video_id = entry.get("id")
        if video_id and video_id not in videos:
            videos[video_id] = {
                "title": entry.get("title"),
                "id": video_id,
                "date": None,
                "type": kind,
                "duration": entry.get("duration"),   # seconds, or null if YouTube does not say
                "thumbnail": thumbnail(video_id),
                "embed_link": video_embed(video_id),
                "watch_link": f"https://www.youtube.com/watch?v={video_id}",
                "playlists": None,
            }

    for tab, kind in VIDEO_TABS:
        before = len(videos)
        for entry in read_tab(tab):
            add_video(entry, kind)
        say(f"  {tab}: {len(videos) - before}")

    # --- 2. the list of playlists
    found = {}

    def collect_playlists(entries, tab, depth=0):
        for entry in entries:
            playlist_id = playlist_id_of(entry)
            if playlist_id:
                found.setdefault(playlist_id, {"name": entry.get("title"), "tab": tab})
            elif depth == 0 and "/playlists?" in (entry.get("url") or ""):
                # Some channels group playlists in sections, and each section has its own page
                try:
                    collect_playlists(youtube.read(entry["url"])["entries"], tab, depth + 1)
                except (MissingTab, ToolError) as error:
                    problems.append(f'The playlist section "{entry.get("title")}" could not be read: {error}')

    for tab in PLAYLIST_TABS:
        collect_playlists(read_tab(tab), tab)

    if not info:
        raise ToolError(f"{unquote(base)} has no public videos or playlists.")
    channel_id = info.get("channel_id")

    # Auto-generated music channels have no video tabs, but their uploads list still works
    if not videos and not problems and channel_id:
        try:
            for entry in youtube.read(f"https://www.youtube.com/playlist?list=UU{channel_id[2:]}")["entries"]:
                if not is_unavailable(entry):
                    add_video(entry, video_type(entry))
        except (MissingTab, ToolError):
            pass

    # --- 3. what is inside each playlist
    say(f"  playlists: {len(found)}")
    playlists = []
    for number, (playlist_id, item) in enumerate(found.items(), 1):
        link = f"https://www.youtube.com/playlist?list={playlist_id}"
        result = {
            "name": item["name"],
            "id": playlist_id,
            "description": None,
            "embed_link": playlist_embed(playlist_id),
            "playlist_link": link,
            "video_count": None,
            "unavailable_count": None,
            "videos": None,
        }
        try:
            page = youtube.read(link)
        except (MissingTab, ToolError) as error:
            problems.append(f'The playlist "{item["name"]}" ({playlist_id}) could not be read: {error}')
            say(f"  [{number}/{len(found)}] ! could not read {item['name']}: {error}")
            playlists.append(result)
            continue

        owner = page.get("channel_id")
        saved_from_elsewhere = item["tab"] == "playlists" and owner and channel_id and owner != channel_id
        if saved_from_elsewhere and not include_saved:
            say(f"  [{number}/{len(found)}] skipped {item['name']} (made by {page.get('channel')})")
            continue

        usable = [e for e in page["entries"] if e.get("id") and not is_unavailable(e)]
        result["name"] = page.get("title") or item["name"]
        result["description"] = (page.get("description") or "").strip() or None
        result["video_count"] = len(usable)
        result["unavailable_count"] = max(page.get("playlist_count") or 0, len(page["entries"])) - len(usable)
        result["videos"] = [{
            "position": position,
            "title": entry["title"],
            "id": entry["id"],
            "date": None,
            "type": video_type(entry),
            "duration": entry.get("duration"),
            "thumbnail": thumbnail(entry["id"]),
            "embed_link": video_embed(entry["id"]),
            "channel": entry.get("channel") or entry.get("uploader"),
        } for position, entry in enumerate(usable, 1)]
        playlists.append(result)
        say(f"  [{number}/{len(found)}] {result['name']}: {len(usable)} videos")

        for entry in usable:
            # The channel's own videos that are only reachable through a playlist (unlisted ones)
            if channel_id and entry.get("channel_id") == channel_id:
                add_video(entry, video_type(entry))
            video = videos.get(entry["id"])
            if video:
                video["playlists"] = video["playlists"] or []
                if all(p["id"] != playlist_id for p in video["playlists"]):
                    video["playlists"].append({
                        "name": result["name"], "id": playlist_id, "embed_link": result["embed_link"]})

    return {
        "channel": {
            "name": info.get("channel") or info.get("uploader"),
            "id": channel_id,
            "handle": info.get("uploader_id"),
            "link": f"https://www.youtube.com/channel/{channel_id}" if channel_id else unquote(base),
            "description": (info.get("description") or "").strip() or None,
            "total_videos": len(videos),
            "total_playlists": len(playlists),
            "scraped_at": started,
        },
        "videos": list(videos.values()),
        "playlists": playlists,
        "problems": problems,
    }


# ---------------------------------------------------------------- dates

def all_entries(data):
    """Every video record in the file: the channel's own list first, then the ones in playlists."""
    yield from data["videos"]
    for playlist in data["playlists"]:
        yield from playlist["videos"] or []


def fill_details(data, details):
    """Copy known dates and types into every place a video appears."""
    listed = {video["id"]: video["type"] for video in data["videos"] if video["type"]}
    for entry in all_entries(data):
        date, kind = details.get(entry["id"], (None, None))
        entry["date"] = entry["date"] or date
        entry["type"] = listed.get(entry["id"]) or entry["type"] or kind


def details_from_file(path):
    """Dates already saved by an earlier run. They never change, so there is no need to read them again."""
    try:
        with open(path, encoding="utf-8") as file:
            return {e["id"]: (e["date"], e["type"]) for e in all_entries(json.load(file)) if e.get("date")}
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return {}


def details_from_catalog(channel_id):
    """Dates Suhuf's own catalog has, so that those videos' pages need not be opened."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                        "content", "dawah", "catalog", f"{channel_id}.json")
    try:
        with open(path, encoding="utf-8") as file:
            return {v["id"]: (v["published"][:10], "short" if v.get("vertical") else None)
                    for v in json.load(file)["videos"] if v.get("published")}
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return {}


def read_dates(youtube, data, details, checkpoint, say=print):
    """Reads the page of every video that has no date yet. Returns a note if it had to stop early."""
    waiting = list(dict.fromkeys(e["id"] for e in all_entries(data) if e["id"] not in details))
    if not waiting:
        return None
    say(f"Reading dates for {len(waiting)} videos, one page each. Ctrl+C stops, and the next run continues.")
    misses = 0
    for number, video_id in enumerate(waiting, 1):
        try:
            date, kind = youtube.read_video_page(video_id)
        except RateLimited:
            misses = 10
        else:
            misses = 0 if date else misses + 1
            if date:
                details[video_id] = (date, kind)
        if misses >= 10:   # not a few odd videos: YouTube has stopped answering
            return ("YouTube stopped answering before all the dates were read, which is usually a temporary limit. "
                    "Wait about an hour and run the same command again to get the rest.")
        if number % 25 == 0 or number == len(waiting):
            say(f"  dates: {number}/{len(waiting)}")
            checkpoint()
        time.sleep(youtube.delay * 2)
    return None


# ---------------------------------------------------------------- every channel of Suhuf's

PROJECT = os.path.dirname(os.path.abspath(__file__))
EXPORTS = os.path.join(PROJECT, "YouTubeChannelsJSONs")


def chosen_channels():
    """(id, handle) of each channel in scholars.json and shows.json, in their order."""
    channels = {}
    for name, key in (("scholars.json", "scholars"), ("shows.json", "shows")):
        path = os.path.join(PROJECT, "content", "dawah", name)
        try:
            with open(path, encoding="utf-8") as file:
                for owner in json.load(file)[key]:
                    for channel in owner["channels"]:
                        channels.setdefault(channel["id"], channel.get("handle"))
        except (OSError, ValueError, KeyError, TypeError):
            raise ToolError(f"--all works inside the Suhuf project only: {path} could not be read.") from None
    return list(channels.items())


def exports_here():
    """The newest export of each channel in the folder, whatever its file is called."""
    newest = {}
    for name in sorted(os.listdir(EXPORTS)) if os.path.isdir(EXPORTS) else []:
        if not name.lower().endswith(".json"):
            continue
        path = os.path.join(EXPORTS, name)
        try:
            with open(path, encoding="utf-8") as file:
                data = json.load(file)
            channel = data["channel"]
            at = datetime.fromisoformat(channel["scraped_at"])
            whole = not data["problems"] and all(video["date"] for video in data["videos"])
        except (OSError, ValueError, KeyError, TypeError):
            continue
        if channel["id"] not in newest or at > newest[channel["id"]][1]:
            newest[channel["id"]] = (path, at, whole)
    return newest


def export_all(youtube, args):
    """Returns the exit code: 0 once every channel's file is there and whole."""
    channels = chosen_channels()
    here = exports_here()
    os.makedirs(EXPORTS, exist_ok=True)
    unfinished = []
    asked = failed = 0
    for number, (channel_id, handle) in enumerate(channels, 1):
        name = handle or channel_id
        path, at, whole = here.get(channel_id, (None, None, False))
        print(f"\n[{number}/{len(channels)}] {name}")
        if whole and datetime.now(timezone.utc) - at < timedelta(days=1):
            print("  whole and from the last day: left as it is")
            continue
        if asked:
            time.sleep(5)
        asked += 1
        try:
            outcome = export(youtube, channel_id, path or os.path.join(EXPORTS, f"{name.lstrip('@')}.json"), args)
        except ToolError as error:
            print(f"  ! {error}")
            unfinished.append(name)
            failed += 1
            if failed == 2:   # not one odd channel: the connection, or YouTube has had enough
                outcome = "stopped"
            else:
                continue
        else:
            failed = 0
            if outcome != "whole":
                unfinished.append(name)
        if outcome == "stopped":
            unfinished = [*dict.fromkeys(unfinished + [h or i for i, h in channels[number:]])]
            break
    print("\nNow bring them in:\n\n    pnpm content:dawah\n")
    if unfinished:
        print("Not whole yet: " + ", ".join(unfinished) + "\n"
              "Run the same command again later (if YouTube stopped answering, in about an hour): "
              "it goes on from here.")
    return 1 if unfinished else 0


# ---------------------------------------------------------------- command line

def default_filename(channel):
    name = (channel["handle"] or channel["name"] or channel["id"] or "channel").lstrip("@")
    return (re.sub(r'[\\/:*?"<>|\s]+', "_", name).strip("._") or "channel") + ".json"


def save(data, path):
    temporary = path + ".part"
    with open(temporary, "w", encoding="utf-8") as file:
        json.dump(data, file, ensure_ascii=False, indent=2)
    os.replace(temporary, path)


def export(youtube, channel, path, args):
    """One channel into its file. Returns "whole", "partial", or "stopped" (by Ctrl+C or by YouTube)."""
    data = scrape(youtube, channel, args.include_saved)
    path = path or default_filename(data["channel"])
    details = {**details_from_catalog(data["channel"]["id"]), **details_from_file(path)}

    def checkpoint():
        fill_details(data, details)
        save(data, path)

    checkpoint()
    note = None
    if not args.no_dates:
        try:
            note = read_dates(youtube, data, details, checkpoint)
        except KeyboardInterrupt:
            note = "Stopped before all the dates were read. Run the same command again to get the rest."
        if note:
            data["problems"].append(note)
            print(f"  ! {note}")
        checkpoint()
    undated = sum(not video["date"] for video in data["videos"])
    print(f"\nSaved {data['channel']['total_videos']} videos and "
          f"{data['channel']['total_playlists']} playlists to {os.path.abspath(path)}")
    if undated and not args.no_dates:
        print(f"{undated} of the channel's videos have no date yet.")
    if data["problems"]:
        print('Something could not be read. The details are under "problems" in the file.')
        print("Run it again later. If it keeps happening, update with: pip install -U yt-dlp")
    return "stopped" if note else "partial" if data["problems"] else "whole"


def main():
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")   # Arabic titles on Windows

    parser = argparse.ArgumentParser(description="Save a YouTube channel's videos and playlists as JSON.")
    parser.add_argument("channel", nargs="?", help="channel link, @handle or channel ID")
    parser.add_argument("--all", action="store_true",
                        help="every channel of Suhuf's Dawah section, into YouTubeChannelsJSONs/")
    parser.add_argument("-o", "--output", help="name of the JSON file (default: the channel's handle)")
    parser.add_argument("--lang", help="language for titles, for example ar. Use it if YouTube gives "
                                       "translated English titles instead of the original ones")
    parser.add_argument("--delay", type=float, default=0.5, help="seconds to wait between requests (default 0.5)")
    parser.add_argument("--no-dates", action="store_true", help="skip the dates, which is much faster")
    parser.add_argument("--include-saved", action="store_true",
                        help="also include playlists that the channel saved from other channels")
    args = parser.parse_args()

    if args.all and (args.channel or args.output):
        parser.error("--all takes no channel and no -o: it knows both")

    asked = not args.channel and not args.all
    code = 0
    try:
        if args.all:
            return export_all(YouTube(args.delay, args.lang or "ar"), args)
        folder = os.path.dirname(args.output or "")
        if folder and not os.path.isdir(folder):
            raise ToolError(f'The folder "{folder}" does not exist, so the file could not be saved there.')
        channel = args.channel or input("Channel link, @handle or ID: ")
        export(YouTube(args.delay, args.lang), channel, args.output, args)
    except ToolError as error:
        print(f"\n{error}", file=sys.stderr)
        code = 1
    except OSError as error:
        print(f"\nCould not save the file: {error}", file=sys.stderr)
        code = 1
    except (KeyboardInterrupt, EOFError):
        print("\nStopped." + ("" if args.all else " Nothing was saved."), file=sys.stderr)
        code = 1
    if asked and os.name == "nt":
        input("\nPress Enter to close.")
    return code


if __name__ == "__main__":
    sys.exit(main())
