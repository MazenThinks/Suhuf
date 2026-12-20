'use client';

import surahFile from '@content/surahs.json';
import { canPlaySegment, inItem, isPartial, itemRange, neighborItems } from '@/lib/audio/scope';
import { type PlayerSession, sanitizeSession, serializeSession } from '@/lib/audio/session';
import {
  type AyahTiming,
  ayahAt,
  hasBismillahHeading,
  moveItem,
  perAyahSequence,
  timingOf,
  validateTimings,
} from '@/lib/audio/sync';
import type { Place } from '@/lib/divisions';
import {
  ayahTimingsUrl,
  everyAyahUrl,
  hasTimings,
  type Recitation,
  surahFileUrl,
} from '@/lib/reciters';
import {
  currentItem,
  PLAYER_STORAGE_KEY,
  type PlayerState,
  playerStore,
  type QueueItem,
} from '@/stores/player';

/**
 * The audio engine (architecture §5.2, §6): one HTMLAudioElement for the whole visit, created on
 * first use and never rendered by React, so navigation and a language switch (which re-mounts the
 * locale layout) never interrupt it. Components read the player store and call these functions.
 *
 * Two ways to play a Surah, both following the recitation from exact data only:
 * - whole-Surah file (mp3quran v4) with its published Ayah timings: the default;
 * - per-Ayah files (EveryAyah), each file one Ayah, the Bismillah file first: used when a Surah has
 *   no timings (or they can't be loaded) and the reciter has such a folder.
 * Without either, the file plays and the store says sync "none": the honest "not available" state.
 *
 * An item can be a range of Ayahs (lib/audio/scope.ts): it starts at its first Ayah (Ayah 1 with
 * the file's start, Bismillah included) and ends where the timings say its last Ayah ends, or with
 * its last per-Ayah file. A recording that can't do that exactly doesn't play the range at all.
 *
 * A VBR file (recitation.vbr) is followed only while it plays on from its start: browsers place a
 * seek in it from an approximate table, so after a move anywhere else the store says sync "lost"
 * until the file starts over (architecture §6).
 *
 * Repeats (the owner's tenth pass): each Ayah plays `repeatVerse` times before the next, where the
 * player can go straight back to it (per-Ayah files, or timings in a file that seeks exactly); the
 * queue, the range, plays `repeatRange` times, then stops. Either can be Infinity: until stopped.
 */

const ayahCounts: readonly number[] = (surahFile as { surahs: { ayahCount: number }[] }).surahs.map(
  (s) => s.ayahCount,
);
const ayahCount = (surah: number) => ayahCounts[surah - 1] ?? 0;

const get = playerStore.getState;
const set = (change: Partial<PlayerState>) => playerStore.setState(change);

let audio: HTMLAudioElement | null = null;
/** Per-Ayah mode: loads the next file while the current one plays (18–83 ms switch, measured). */
let preloader: HTMLAudioElement | null = null;

/** Every load gets a number; late results of an earlier load are dropped. */
let loadToken = 0;
let timings: AyahTiming[] | null = null;
let sequence: number[] | null = null;
let sequenceIndex = 0;
/** The Ayah being counted for "Repeat verse", and how many times it has started. */
let verseAyah: number | null = null;
let verseRound = 1;
/** Which time through the queue (the range) this is. */
let rangeRound = 1;
/** Seconds to move to once the file's duration is known. */
let pendingSeek: number | null = null;
/** Muted while waiting to start at an Ayah: playback starts inside the click (iOS), silently. */
let silencedForSeek = false;
/** A move within a VBR file (anywhere but its start): the Ayah is no longer known exactly. */
let placeLost = false;
/** The current item's Ayahs. */
let range = { from: 1, to: 0, count: 0 };
/** Timings mode, a range that ends before its Surah does: where its last Ayah ends, in ms. */
let rangeEnd: number | null = null;
/** The item has reached its end (a range ends mid-file): Play starts it again. */
let ended = false;
/** A saved session, shown paused; nothing downloads until Play. */
let restored: { position: number; ayah: number | null } | null = null;
let timingsAbort: AbortController | null = null;
let frame = 0;
let labels: { title: string; artist: string; album: string } | null = null;

const timingsCache = new Map<string, Promise<AyahTiming[]>>();

function fetchTimings(code: string, surah: number, signal: AbortSignal): Promise<AyahTiming[]> {
  const key = `${code}|${surah}`;
  let promise = timingsCache.get(key);
  if (!promise) {
    promise = fetch(ayahTimingsUrl(code, surah), { signal })
      .then((response) => {
        if (!response.ok) throw new Error(`timings ${code} ${surah}: HTTP ${response.status}`);
        return response.json();
      })
      .then((body) => validateTimings(body, surah, ayahCount(surah)));
    promise.catch(() => timingsCache.delete(key));
    timingsCache.set(key, promise);
  }
  return promise;
}

function element(): HTMLAudioElement {
  if (audio) return audio;
  const a = new Audio();
  a.preload = 'auto';
  a.addEventListener('playing', () => {
    set({ status: 'playing', error: null });
    startFrames();
    updatePlaybackState();
  });
  a.addEventListener('pause', () => {
    if (get().status !== 'loading' || a.ended) set({ status: 'paused' });
    stopFrames();
    updatePlaybackState();
    save();
  });
  a.addEventListener('waiting', () => set({ status: 'loading' }));
  a.addEventListener('loadedmetadata', () => {
    if (pendingSeek !== null && Number.isFinite(a.duration)) {
      moveTo(Math.min(pendingSeek, Math.max(0, a.duration - 1)));
      pendingSeek = null;
    }
    set({ duration: Number.isFinite(a.duration) ? a.duration : 0 });
    updatePositionState();
  });
  a.addEventListener('durationchange', () =>
    set({ duration: Number.isFinite(a.duration) ? a.duration : 0 }),
  );
  a.addEventListener('timeupdate', tick);
  a.addEventListener('progress', tick);
  a.addEventListener('seeked', () => {
    tick();
    updatePositionState();
  });
  a.addEventListener('ratechange', updatePositionState);
  a.addEventListener('ended', onEnded);
  a.addEventListener('error', () => {
    if (!a.getAttribute('src')) return;
    const code = a.error?.code;
    set({
      status: 'error',
      error: code === MediaError.MEDIA_ERR_NETWORK ? 'network' : 'unavailable',
    });
    stopFrames();
  });
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') save();
    else if (!a.paused) startFrames();
  });
  setUpMediaSession();
  audio = a;
  applySettings();
  return a;
}

function applySettings() {
  if (!audio) return;
  const { volume, muted, speed } = get();
  audio.volume = volume;
  audio.muted = muted || silencedForSeek;
  // Loading a new file resets playbackRate to defaultPlaybackRate: set both.
  audio.defaultPlaybackRate = speed;
  audio.playbackRate = speed;
}

function setSource(url: string) {
  const a = element();
  a.src = url;
  applySettings();
}

/** Whole-Surah mode with timings in a VBR file: a seek there lands only approximately. */
function seeksApproximately(): boolean {
  const item = currentItem(get());
  return Boolean(
    item?.recitation.vbr &&
      hasTimings(item.recitation, item.surah) &&
      sequence === null &&
      get().sync !== 'none',
  );
}

/**
 * Moves within the file playing. In a VBR file, anywhere but its start, the browser's position may
 * be off by a second or more (measured), so the Ayah is no longer known: sync "lost", until the
 * file plays from its start again.
 */
function moveTo(seconds: number) {
  element().currentTime = seconds;
  if (!seeksApproximately()) return;
  placeLost = seconds > 0;
  // Lost: neither the Ayah nor where a range ends is known any more (it plays to the file's end).
  if (placeLost) set({ sync: 'lost', current: null, span: null });
  else if (timings) set({ sync: 'timings', span: spanOf() });
}

function startPlayback() {
  const a = element();
  set({ status: 'loading' });
  a.play().catch((error: unknown) => {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    // NotAllowedError: the browser wants a press of Play first.
    set({ status: 'paused' });
  });
}

/* ------------------------------------------------------------------------------------------ */
/* The Ayah being recited                                                                       */
/* ------------------------------------------------------------------------------------------ */

function startFrames() {
  if (frame || document.visibilityState !== 'visible') return;
  const loop = () => {
    tick();
    frame = audio && !audio.paused ? requestAnimationFrame(loop) : 0;
  };
  frame = requestAnimationFrame(loop);
}

function stopFrames() {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
}

function bufferedAhead(a: HTMLAudioElement) {
  const t = a.currentTime;
  for (let i = 0; i < a.buffered.length; i++) {
    if (a.buffered.start(i) <= t + 0.5 && a.buffered.end(i) >= t) return a.buffered.end(i) - t;
  }
  return 0;
}

function tick() {
  const a = audio;
  const item = currentItem(get());
  if (!a || !item || restored) return;
  const t = a.currentTime;
  const state = get();
  let current: number | null = state.current;
  if (state.sync === 'timings' && timings) {
    current = ayahAt(timings, t * 1000, hasBismillahHeading(item.surah));
    let looped = false;
    if (!silencedForSeek && !seeksApproximately()) {
      // The Ayah counted has ended (or was passed while the page was hidden): again, if it is to
      // be heard more times. Checked before a new Ayah starts the count again.
      const verse =
        verseAyah !== null && verseRound < state.repeatVerse ? timingOf(timings, verseAyah) : null;
      if (verse && t * 1000 >= verse.end - 30) {
        a.currentTime = verse.start / 1000;
        current = verse.ayah;
        looped = true;
        countVerse(verse.ayah, verseRound + 1);
      } else if (
        current !== null &&
        current >= 1 &&
        current !== verseAyah &&
        inItem(item, current)
      ) {
        countVerse(current, 1);
      }
    }
    if (!looped && rangeEnd !== null && !silencedForSeek && !ended && t * 1000 >= rangeEnd - 30) {
      endOfItem();
      return;
    }
  } else if (state.sync === 'per-ayah' && sequence) {
    current = sequence[sequenceIndex] ?? null;
  } else if (state.sync === 'none' || state.sync === 'lost') {
    current = null;
  }
  // Stopped at the end of a range: nothing is being recited.
  if (ended && a.paused) current = null;
  const buffered = bufferedAhead(a);
  if (
    current !== state.current ||
    Math.abs(t - state.position) >= 0.25 ||
    Math.abs(buffered - state.buffered) >= 1
  ) {
    set({ current, position: t, buffered });
  }
  if (!a.paused) saveSoon();
}

/* ------------------------------------------------------------------------------------------ */
/* Loading a Surah                                                                              */
/* ------------------------------------------------------------------------------------------ */

type LoadOptions = {
  autoplay: boolean;
  /** Start at this Ayah (needs timings or per-Ayah files). */
  fromAyah?: number;
  /** Start this many seconds into the file (a saved session). */
  position?: number;
  /** Per-Ayah mode, a saved session: the Ayah whose file was playing. */
  sessionAyah?: number | null;
};

/** The first place to play for "from Ayah n": Ayah 1 starts with its Bismillah, as read. */
const startOf = (surah: number, ayah: number) =>
  ayah === 1 && hasBismillahHeading(surah) ? 0 : ayah;

/** The item's place in the file: where its first Ayah starts and its last one ends, in seconds. */
function spanOf(): PlayerState['span'] {
  if (!timings || placeLost || (range.from === 1 && rangeEnd === null)) return null;
  const item = currentItem(get());
  const first =
    range.from === 1 || !item
      ? null
      : (timingOf(timings, startOf(item.surah, range.from)) ?? timingOf(timings, range.from));
  return { start: first ? first.start / 1000 : 0, end: rangeEnd === null ? null : rangeEnd / 1000 };
}

/** The recording can't play the item's Ayahs on their own: nothing plays, and the player says so. */
function failRange() {
  loadToken++;
  silencedForSeek = false;
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  applySettings();
  set({ status: 'error', error: 'range', sync: 'none', current: null, span: null });
  stopFrames();
}

function load(item: QueueItem, options: LoadOptions) {
  const token = ++loadToken;
  restored = null;
  range = itemRange(item);
  rangeEnd = null;
  ended = false;
  timingsAbort?.abort();
  timingsAbort = null;
  timings = null;
  sequence = null;
  // A range starts at its first Ayah (from Ayah 1: the file's start), unless a session says where.
  const fromAyah =
    options.fromAyah ??
    (!options.position && options.sessionAyah == null && range.from > 1 ? range.from : undefined);
  countVerse(null, 1);
  pendingSeek = null;
  silencedForSeek = false;
  placeLost = false;
  preloader?.removeAttribute('src');
  set({
    sync: 'loading',
    current: null,
    position: options.position ?? 0,
    duration: 0,
    buffered: 0,
    span: null,
    error: null,
  });
  if (!options.autoplay) set({ status: 'paused' });
  updateMediaMetadata();

  const { recitation, surah } = item;
  if (isPartial(item) && !canPlaySegment(recitation, { surah, ...range })) return failRange();
  if (options.sessionAyah !== undefined && options.sessionAyah !== null && recitation.everyAyah) {
    startPerAyah(item, options.sessionAyah, options.autoplay, options.position);
    return;
  }
  if (hasTimings(recitation, surah)) {
    setSource(surahFileUrl(recitation, surah));
    if (options.position) pendingSeek = options.position;
    const waitForAyah = fromAyah !== undefined;
    if (options.autoplay) {
      // Start now, inside the press of Play. To begin at an Ayah, play silently until its time is known.
      if (waitForAyah) {
        silencedForSeek = true;
        applySettings();
      }
      startPlayback();
    }
    const controller = new AbortController();
    timingsAbort = controller;
    fetchTimings(recitation.code, surah, controller.signal).then(
      (loaded) => {
        if (token !== loadToken) return;
        timings = loaded;
        rangeEnd = range.to < range.count ? (timingOf(loaded, range.to)?.end ?? null) : null;
        set({ sync: placeLost ? 'lost' : 'timings', span: spanOf() });
        if (fromAyah !== undefined) {
          const start = timingOf(loaded, startOf(surah, fromAyah)) ?? timingOf(loaded, fromAyah);
          if (start) moveTo(start.start / 1000);
          silencedForSeek = false;
          applySettings();
        }
        tick();
      },
      () => {
        if (token !== loadToken) return;
        silencedForSeek = false;
        applySettings();
        if (recitation.everyAyah) {
          // Timings listed but not available: the same reciter's per-Ayah files instead.
          startPerAyah(item, fromAyah ?? 0, options.autoplay || !element().paused);
        } else if (isPartial(item)) {
          failRange();
        } else {
          set({ sync: 'none', current: null });
        }
      },
    );
    return;
  }
  if (recitation.everyAyah) {
    startPerAyah(item, fromAyah ?? 0, options.autoplay);
    return;
  }
  setSource(surahFileUrl(recitation, surah));
  if (options.position) pendingSeek = options.position;
  set({ sync: 'none' });
  if (options.autoplay) startPlayback();
}

function startPerAyah(item: QueueItem, fromAyah: number, autoplay: boolean, position?: number) {
  sequence = perAyahSequence(item.surah, ayahCount(item.surah)).filter((ayah) =>
    inItem(item, ayah),
  );
  const first = sequence.indexOf(startOf(item.surah, fromAyah));
  set({ sync: 'per-ayah' });
  playSequence(Math.max(first, 0), autoplay);
  if (position) pendingSeek = position;
}

function playSequence(index: number, autoplay: boolean) {
  const item = currentItem(get());
  if (!item || !sequence || !item.recitation.everyAyah) return;
  const folder = item.recitation.everyAyah;
  sequenceIndex = index;
  const ayah = sequence[index] ?? 0;
  setSource(everyAyahUrl(folder, item.surah, ayah));
  set({ current: ayah, position: 0, duration: 0, buffered: 0 });
  countVerse(ayah >= 1 ? ayah : null, 1);
  const next = sequence[index + 1];
  if (next !== undefined) {
    preloader ??= new Audio();
    preloader.preload = 'auto';
    preloader.src = everyAyahUrl(folder, item.surah, next);
  }
  if (autoplay) startPlayback();
}

/** The Ayah counted for "Repeat verse", and which time this is; mirrored in the store. */
function countVerse(ayah: number | null, round: number) {
  verseAyah = ayah;
  verseRound = round;
  showRound();
}

function showRound() {
  const shown = get().round;
  if (shown.range !== rangeRound || shown.verse !== verseRound) {
    set({ round: { range: rangeRound, verse: verseRound } });
  }
}

function onEnded() {
  const state = get();
  const a = element();
  if (state.sync === 'per-ayah' && sequence) {
    const ayah = sequence[sequenceIndex] ?? 0;
    // The file is the Ayah: again from its start, as many times as asked.
    if (ayah >= 1 && verseRound < state.repeatVerse) {
      countVerse(ayah, verseRound + 1);
      a.currentTime = 0;
      startPlayback();
      return;
    }
    if (sequenceIndex + 1 < sequence.length) {
      playSequence(sequenceIndex + 1, true);
      return;
    }
  } else if (
    state.sync === 'timings' &&
    timings &&
    verseAyah !== null &&
    verseRound < state.repeatVerse &&
    !seeksApproximately()
  ) {
    // The file's last Ayah ended with the file.
    const verse = timingOf(timings, verseAyah);
    if (verse) {
      countVerse(verse.ayah, verseRound + 1);
      a.currentTime = verse.start / 1000;
      startPlayback();
      return;
    }
  }
  endOfItem();
}

/**
 * The item is over (its file ended, or its range did): the next one; at the queue's end, the range
 * again, as many times as asked, then stop.
 */
function endOfItem() {
  if (ended) return;
  ended = true;
  noteListening(0, null);
  const { queue, index, repeatRange } = get();
  if (!queue[index]) return;
  if (index + 1 < queue.length) return playIndex(index + 1);
  if (rangeRound < repeatRange) {
    rangeRound += 1;
    return playIndex(0);
  }
  finish();
}

/** Pauses where the queue ended; Play starts it again from its first item. */
function finish() {
  audio?.pause();
  ended = true;
  set({ status: 'paused', current: null });
  save();
}

/**
 * Next or previous item, pressed by the listener (or a media key). Past the end of the queue: what
 * follows in the Mushaf, with the same recording (scope.ts), if it can play that exactly; it joins
 * the queue.
 */
function advance(step: 1 | -1) {
  const { queue, index } = get();
  const item = queue[index];
  if (!item) return;
  if (step === 1) {
    if (index + 1 < queue.length) return playIndex(index + 1);
    const next = neighborItems(item, 1);
    if (!Array.isArray(next)) return;
    set({ queue: [...queue, ...next] });
    return playIndex(index + 1);
  }
  if (index > 0) return playIndex(index - 1);
  const previous = neighborItems(item, -1);
  if (previous === null || previous === 'unplayable') return;
  set({ queue: [...previous, ...queue], index: previous.length });
  playIndex(0);
}

/* ------------------------------------------------------------------------------------------ */
/* Saving the session                                                                           */
/* ------------------------------------------------------------------------------------------ */

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function saveSoon() {
  if (saveTimer !== undefined) return;
  saveTimer = setTimeout(() => {
    saveTimer = undefined;
    save();
  }, 5000);
}

function save() {
  const s = get();
  const ayah = restored
    ? restored.ayah
    : s.sync === 'per-ayah' && sequence
      ? (sequence[sequenceIndex] ?? null)
      : null;
  const session: PlayerSession & { duration: number } = {
    queue: s.queue,
    index: s.index,
    // A place still to move to (a resumed Surah, before its file has loaded) is where it is.
    position: restored ? restored.position : (pendingSeek ?? audio?.currentTime ?? s.position),
    ayah,
    volume: s.volume,
    muted: s.muted,
    speed: s.speed,
    repeatRange: s.repeatRange,
    repeatVerse: s.repeatVerse,
    duration: s.duration,
  };
  try {
    window.localStorage.setItem(PLAYER_STORAGE_KEY, serializeSession(session));
  } catch {
    // Storage full or blocked: the player still works, it just won't remember.
  }
  noteListening(session.position, ayah);
}

/**
 * My Library's listening history ("Continue listening", spec §4.6): where the Surah playing
 * stopped, noted with each save of the session, only once it has really been played (not a
 * session shown paused after a reload). The library loads on demand; if this browser can't keep
 * it, nothing is noted.
 */
function noteListening(position: number, ayah: number | null) {
  const item = currentItem(get());
  if (!item || restored || !audio?.getAttribute('src') || get().status === 'error') return;
  const code = item.recitation.code;
  const finished = ended;
  void import('@/stores/library')
    .then(({ withLibrary }) =>
      withLibrary((library) =>
        library.recordListening(code, item.surah, finished ? 0 : position, { ayah, finished }),
      ),
    )
    .catch(() => {});
}

/* ------------------------------------------------------------------------------------------ */
/* Media Session (lock screen, media keys)                                                      */
/* ------------------------------------------------------------------------------------------ */

function setUpMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
    ['play', () => resume()],
    ['pause', () => pause()],
    ['previoustrack', () => advance(-1)],
    ['nexttrack', () => advance(1)],
    ['seekto', (details) => details.seekTime !== undefined && seek(details.seekTime)],
    ['seekbackward', (details) => seek(get().position - (details.seekOffset ?? 10))],
    ['seekforward', (details) => seek(get().position + (details.seekOffset ?? 10))],
    ['stop', () => stop()],
  ];
  for (const [action, handler] of handlers) {
    try {
      navigator.mediaSession.setActionHandler(action, handler);
    } catch {
      // Not every browser supports every action.
    }
  }
}

function updateMediaMetadata() {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata =
    labels && currentItem(get()) ? new MediaMetadata({ ...labels }) : null;
}

function updatePlaybackState() {
  if (!('mediaSession' in navigator) || !audio) return;
  navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing';
}

function updatePositionState() {
  if (!('mediaSession' in navigator) || !audio || !Number.isFinite(audio.duration)) return;
  try {
    navigator.mediaSession.setPositionState({
      duration: audio.duration,
      playbackRate: audio.playbackRate,
      position: Math.min(audio.currentTime, audio.duration),
    });
  } catch {
    // Inconsistent values while a file loads: the next event sets them.
  }
}

/* ------------------------------------------------------------------------------------------ */
/* What components call                                                                         */
/* ------------------------------------------------------------------------------------------ */

/** Plays a Surah now, replacing the queue; optionally from an Ayah ("play from here"). */
export function play(item: QueueItem, fromAyah?: number) {
  const state = get();
  const playing = currentItem(state);
  if (
    playing &&
    playing.surah === item.surah &&
    playing.recitation.code === item.recitation.code &&
    !restored &&
    state.status !== 'error' &&
    // The item playing has this Ayah (or is the whole Surah asked for).
    (fromAyah === undefined ? !isPartial(playing) : inItem(playing, fromAyah))
  ) {
    if (fromAyah !== undefined) return playFromAyah(fromAyah);
    return resume();
  }
  rangeRound = 1;
  set({ queue: [item], index: 0 });
  load(item, { autoplay: true, fromAyah });
  save();
}

/**
 * Plays a Surah from a saved place ("Continue listening"): seconds into its file, or for per-Ayah
 * files the Ayah and the seconds into its file. In a VBR file the place is approximate, so the
 * Ayah isn't followed until the file starts over (architecture §6), as after any move there.
 */
export function playFrom(item: QueueItem, place: { position: number; ayah?: number | null }) {
  rangeRound = 1;
  set({ queue: [item], index: 0 });
  load(item, { autoplay: true, position: place.position, sessionAyah: place.ayah ?? null });
  save();
}

/** Adds a Surah to the end of the queue (plays it if nothing is queued). */
export function enqueue(item: QueueItem) {
  if (get().queue.length === 0) return play(item);
  set({ queue: [...get().queue, item] });
  save();
}

/**
 * Plays a selection now (a range, a division, a playlist…), replacing the queue: its items are from
 * scope.selectionItems, for a recording that can play them (unplayableSegments empty). It starts
 * at its first item, or at `at` when an item holds that Ayah; with `autoplay` false it waits there,
 * paused. When `at` is the Ayah being recited, in the same file, playback goes on without a break
 * and only where it ends changes (the listener editing the range while it plays).
 */
export function playItems(items: QueueItem[], options: { at?: Place; autoplay?: boolean } = {}) {
  if (items.length === 0) return;
  const autoplay = options.autoplay ?? true;
  let index = 0;
  let fromAyah: number | undefined;
  if (options.at) {
    const [surah, ayah] = options.at;
    const found = items.findIndex((item) => item.surah === surah && inItem(item, ayah));
    if (found >= 0) {
      index = found;
      fromAyah = ayah;
    }
  }
  const item = items[index] as QueueItem;
  const playing = currentItem(get());
  const inPlace =
    fromAyah !== undefined &&
    playing !== null &&
    playing.surah === item.surah &&
    playing.recitation.code === item.recitation.code &&
    !restored &&
    !ended &&
    get().status !== 'error' &&
    Boolean(audio?.getAttribute('src')) &&
    get().current !== null &&
    Math.max(1, get().current ?? 0) === fromAyah;
  rangeRound = 1;
  set({ queue: items, index });
  if (!inPlace || !retarget(item, fromAyah as number)) {
    load(item, { autoplay, fromAyah: fromAyah === itemRange(item).from ? undefined : fromAyah });
  }
  showRound();
  save();
}

/**
 * The item playing becomes `item` (the same Surah and recording, other Ayahs), with `ayah` still
 * being recited: where it starts and ends changes, not what is heard. False where that can't be
 * known (no timings or files loaded, a place lost in a VBR file).
 */
function retarget(item: QueueItem, ayah: number): boolean {
  const state = get();
  if (state.sync === 'timings' && timings && sequence === null && !placeLost) {
    range = itemRange(item);
    rangeEnd = range.to < range.count ? (timingOf(timings, range.to)?.end ?? null) : null;
    set({ span: spanOf() });
    return true;
  }
  if (state.sync === 'per-ayah' && sequence && item.recitation.everyAyah) {
    const next = perAyahSequence(item.surah, ayahCount(item.surah)).filter((n) => inItem(item, n));
    const at = next.indexOf(sequence[sequenceIndex] ?? startOf(item.surah, ayah));
    if (at < 0) return false;
    range = itemRange(item);
    sequence = next;
    sequenceIndex = at;
    const following = next[at + 1];
    if (following !== undefined) {
      preloader ??= new Audio();
      preloader.preload = 'auto';
      preloader.src = everyAyahUrl(item.recitation.everyAyah, item.surah, following);
    } else preloader?.removeAttribute('src');
    return true;
  }
  return false;
}

function playFromAyah(ayah: number) {
  const item = currentItem(get());
  if (!item || !inItem(item, ayah)) return;
  const state = get();
  ended = false;
  if ((state.sync === 'timings' || state.sync === 'lost') && timings) {
    const start = timingOf(timings, startOf(item.surah, ayah)) ?? timingOf(timings, ayah);
    if (!start) return;
    countVerse(ayah, 1);
    moveTo(start.start / 1000);
    tick();
    if (element().paused) startPlayback();
    return;
  }
  if (state.sync === 'per-ayah' && sequence) {
    const index = sequence.indexOf(startOf(item.surah, ayah));
    if (index >= 0) playSequence(index, true);
    return;
  }
  if (state.sync === 'loading') load(item, { autoplay: true, fromAyah: ayah });
}

export function resume() {
  const item = currentItem(get());
  if (!item) return;
  // The queue played to its end: it starts again, from its first item.
  if (ended) {
    rangeRound = 1;
    return playIndex(0);
  }
  if (restored || get().status === 'error' || !audio?.getAttribute('src')) {
    const saved = restored;
    load(item, {
      autoplay: true,
      position: saved?.position ?? (get().status === 'error' ? get().position : 0),
      sessionAyah: saved?.ayah,
    });
    return;
  }
  startPlayback();
}

export function pause() {
  audio?.pause();
}

export function toggle() {
  if (audio && !audio.paused) pause();
  else resume();
}

export function seek(seconds: number) {
  const a = audio;
  if (!a || restored) return;
  const duration = Number.isFinite(a.duration) ? a.duration : get().duration;
  // A range of Ayahs: within it.
  const span = get().span;
  const low = span?.start ?? 0;
  const high = span?.end != null ? Math.max(low, span.end - 0.1) : duration || seconds;
  ended = false;
  moveTo(Math.max(low, Math.min(seconds, high)));
  // Counted again from the Ayah the move lands in.
  countVerse(null, 1);
  tick();
}

/** Plays the Surah from its start: where a VBR file's place is known again (sync "lost"). */
export function playFromStart() {
  const item = currentItem(get());
  if (!item) return;
  if (restored || get().status === 'error' || !audio?.getAttribute('src')) {
    load(item, { autoplay: true });
    return;
  }
  seek(get().span?.start ?? 0);
  if (audio.paused) startPlayback();
}

/** Previous or next Ayah, when the recording can be followed (timings or per-Ayah files). */
export function stepAyah(step: 1 | -1) {
  const item = currentItem(get());
  if (!item) return;
  const { sync, current } = get();
  if (sync === 'per-ayah' && sequence) {
    const index = sequenceIndex + step;
    if (index >= 0 && index < sequence.length) playSequence(index, !element().paused);
    return;
  }
  if (sync !== 'timings' || !timings) return;
  const places = timings.filter(
    (t) =>
      (t.ayah >= 1 || (t.ayah === 0 && hasBismillahHeading(item.surah))) && inItem(item, t.ayah),
  );
  const t = element().currentTime * 1000;
  let index = current === null ? -1 : places.findIndex((p) => p.ayah === current);
  if (index < 0) index = step === 1 ? places.findIndex((p) => p.start > t) - 1 : 0;
  const target = places[Math.max(0, Math.min(places.length - 1, index + step))];
  if (!target) return;
  countVerse(target.ayah >= 1 ? target.ayah : null, 1);
  ended = false;
  moveTo(target.start / 1000);
  tick();
}

/**
 * Moves to this Ayah of the item playing (One Ayah's stepping), playing or paused as before, when
 * the recording can go straight to it: per-Ayah files, or timings in a file that seeks exactly.
 * False, changing nothing, otherwise (a VBR file, no timings, an Ayah outside the item), so the
 * caller can leave the recitation where it is. `current` is set before this returns.
 */
export function goToAyah(ayah: number): boolean {
  const item = currentItem(get());
  if (!item || ayah < 1 || !inItem(item, ayah)) return false;
  const { sync } = get();
  if (sync === 'per-ayah' && sequence) {
    const index = sequence.indexOf(ayah);
    if (index < 0) return false;
    playSequence(index, !element().paused);
    return true;
  }
  if (sync !== 'timings' || !timings || seeksApproximately()) return false;
  const target = timingOf(timings, ayah);
  if (!target) return false;
  // "Repeat verse" counts this Ayah from the start, as after "Next Ayah".
  countVerse(ayah, 1);
  ended = false;
  moveTo(target.start / 1000);
  tick();
  return true;
}

export const stepSurah = (step: 1 | -1) => advance(step);

export function playIndex(index: number) {
  const item = get().queue[index];
  if (!item) return;
  set({ index });
  load(item, { autoplay: true });
  save();
}

/** Moves a queued item up (-1) or down (1). */
export function moveInQueue(index: number, step: 1 | -1) {
  const { queue, index: playing } = get();
  const playingItem = queue[playing];
  const next = moveItem(queue, index, step);
  set({ queue: next, index: playingItem ? next.indexOf(playingItem) : -1 });
  save();
}

/** Removes a queued item other than the one playing. */
export function removeFromQueue(index: number) {
  const { queue, index: playing } = get();
  if (index === playing || index < 0 || index >= queue.length) return;
  set({
    queue: queue.filter((_, i) => i !== index),
    index: index < playing ? playing - 1 : playing,
  });
  save();
}

/** Plays the same Surah from another recording (spec §4.5's switch), from the same Ayah if known. */
export function switchRecitation(recitation: Recitation) {
  const state = get();
  const item = currentItem(state);
  if (!item) return;
  const next = { ...item, recitation };
  const queue = state.queue.map((q, i) => (i === state.index ? next : q));
  set({ queue });
  const from =
    state.current !== null && state.current >= 1 && inItem(item, state.current)
      ? state.current
      : undefined;
  load(next, { autoplay: true, fromAyah: from });
  save();
}

export function setSpeed(speed: number) {
  set({ speed });
  applySettings();
  save();
}

/** How many times the range plays (1–9, or Infinity: until stopped). */
export function setRepeatRange(count: number) {
  set({ repeatRange: count });
  save();
}

/** How many times each Ayah plays (1–9, or Infinity: until stopped or stepped past). */
export function setRepeatVerse(count: number) {
  set({ repeatVerse: count });
  save();
}

export function setVolume(volume: number) {
  set({ volume: Math.max(0, Math.min(1, volume)), muted: volume === 0 ? get().muted : false });
  applySettings();
  save();
}

export function setMuted(muted: boolean) {
  set({ muted });
  applySettings();
  save();
}

/** Stops, empties the queue and hides the player; the settings stay. */
export function stop() {
  loadToken++;
  timingsAbort?.abort();
  restored = null;
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  preloader?.removeAttribute('src');
  timings = null;
  sequence = null;
  rangeRound = 1;
  verseAyah = null;
  verseRound = 1;
  set({
    queue: [],
    index: -1,
    status: 'idle',
    current: null,
    position: 0,
    duration: 0,
    buffered: 0,
    span: null,
    error: null,
    sync: 'loading',
    round: { range: 1, verse: 1 },
  });
  updateMediaMetadata();
  save();
}

/** Lock-screen and media-key labels, in the interface language (set by the player bar). */
export function setLabels(next: { title: string; artist: string; album: string } | null) {
  labels = next;
  updateMediaMetadata();
}

let restoredOnce = false;
/**
 * Reads the saved session (once per visit): the settings, and the queue shown paused at its place.
 * Nothing downloads until Play.
 */
export function restore() {
  if (restoredOnce || get().queue.length > 0) return;
  restoredOnce = true;
  let session: PlayerSession & { duration?: number };
  try {
    const raw = window.localStorage.getItem(PLAYER_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { duration?: unknown };
    session = {
      ...sanitizeSession(parsed),
      duration: typeof parsed.duration === 'number' ? parsed.duration : 0,
    };
  } catch {
    return;
  }
  const { queue, index, position, ayah, volume, muted, speed, repeatRange, repeatVerse } = session;
  set({ volume, muted, speed, repeatRange, repeatVerse });
  if (index < 0) return;
  restored = { position, ayah };
  set({
    queue,
    index,
    status: 'paused',
    sync: 'loading',
    current: null,
    position,
    duration: session.duration && session.duration > position ? session.duration : 0,
  });
  // The catalog may have changed since the session was saved (a server moved, timings added, a
  // file found to be VBR): until Play, swap in what it says now.
  void import('@/lib/reciters-catalog').then(({ findRecitation }) => {
    if (!restored || get().queue !== queue) return;
    set({
      queue: queue.map((item) => {
        const fresh = findRecitation(item.recitation.code);
        return fresh ? { ...item, recitation: fresh } : item;
      }),
    });
  });
}
