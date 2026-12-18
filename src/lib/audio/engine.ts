'use client';

import surahFile from '@content/surahs.json';
import {
  canPlaySegment,
  inItem,
  isPartial,
  itemRange,
  neighborItems,
  partIndexes,
  scopeItems,
  scopeRecording,
} from '@/lib/audio/scope';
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
import type { Place, Segment } from '@/lib/divisions';
import type { PlayScope } from '@/lib/preferences';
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
  type RepeatMode,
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
/** Repeat-Ayah: the Ayah to return to (whole-Surah mode). */
let loopAyah: number | null = null;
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
    if (state.repeat === 'ayah' && !silencedForSeek && !seeksApproximately()) {
      if (loopAyah === null && current !== null && inItem(item, current)) loopAyah = current;
      const loop = loopAyah === null ? null : timingOf(timings, loopAyah);
      if (loop && t * 1000 >= loop.end - 30) {
        a.currentTime = loop.start / 1000;
        current = loop.ayah;
        looped = true;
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
  loopAyah = fromAyah ?? null;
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
    notice: null,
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
  const next = sequence[index + 1];
  if (next !== undefined) {
    preloader ??= new Audio();
    preloader.preload = 'auto';
    preloader.src = everyAyahUrl(folder, item.surah, next);
  }
  if (autoplay) startPlayback();
}

function onEnded() {
  const state = get();
  const a = element();
  if (state.sync === 'per-ayah' && sequence) {
    const ayah = sequence[sequenceIndex] ?? 0;
    if (state.repeat === 'ayah' && ayah >= 1) {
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
    state.repeat === 'ayah' &&
    loopAyah !== null &&
    !seeksApproximately()
  ) {
    const loop = timingOf(timings, loopAyah);
    if (loop) {
      a.currentTime = loop.start / 1000;
      startPlayback();
      return;
    }
  }
  endOfItem();
}

/** The item is over (its file ended, or its range did): repeat it, or go on. */
function endOfItem() {
  if (ended) return;
  ended = true;
  noteListening(0, null);
  const state = get();
  const item = currentItem(state);
  if (!item) return;
  if (state.repeat === 'surah' && item.part) {
    // Repeat the whole selection (a Juz', a page…): its next item, or back to its first.
    const [first, last] = partIndexes(state.queue, state.index);
    return playIndex(state.index < last ? state.index + 1 : first);
  }
  if (state.repeat === 'surah' || state.repeat === 'ayah') {
    // Repeat-Ayah without a way to find the Ayah repeats the item.
    return load(item, { autoplay: true });
  }
  advance(1, true);
}

/** Pauses where the item ended; Play starts it again. */
function finish(notice: PlayerState['notice'] = null) {
  audio?.pause();
  ended = true;
  set({ status: 'paused', current: null, notice });
  save();
}

/**
 * Next or previous item. At the end of the queue (continuous playback, or a press of Next): what
 * follows in the Mushaf, with the same recording (scope.ts), if it can play that exactly.
 */
function advance(step: 1 | -1, automatic: boolean) {
  const { queue, index, repeat, autoAdvance } = get();
  const item = queue[index];
  if (!item) return;
  if (step === 1) {
    if (index + 1 < queue.length) return playIndex(index + 1);
    if (automatic && repeat === 'queue') return playIndex(0);
    if (automatic && !autoAdvance) return finish();
    const next = neighborItems(item, 1);
    if (next === null) return automatic ? finish() : undefined;
    if (next === 'unplayable') return automatic ? finish('cannot-continue') : undefined;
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
    repeat: s.repeat,
    autoAdvance: s.autoAdvance,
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
    ['previoustrack', () => advance(-1, false)],
    ['nexttrack', () => advance(1, false)],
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

/** What happens when a selection played from the chooser ends. */
export type WhenEnded = 'stop' | 'repeat' | 'continue';

/**
 * Plays a selection now (Ayahs, a page, a Juz'…), replacing the queue: its items are from
 * scope.selectionItems, for a recording that can play them (unplayableSegments empty). `then`
 * sets the player's repeat and "when the queue ends" settings: stop, repeat the selection, or
 * play what follows.
 */
export function playItems(items: QueueItem[], then: WhenEnded = 'stop') {
  const first = items[0];
  if (!first) return;
  set({
    queue: items,
    index: 0,
    ...(then === 'repeat'
      ? { repeat: 'surah' as const }
      : { repeat: 'off' as const, autoAdvance: then === 'continue' }),
  });
  load(first, { autoplay: true });
  save();
}

/**
 * "Play to the end of…" (spec §4.4): plays from an Ayah to the end of its page, Juz', Hizb or half
 * Hizb, or of its Surah, then stops; or to the end of the Quran, going on Surah after Surah. The
 * queue becomes exactly that; repeat stays as the listener set it. The recording is the listener's
 * if it can play it exactly, else what `alternative` finds (reciters-catalog's
 * recitationForSelection). Returns the recording that plays, or null if none can (nothing plays).
 */
export function playScope(
  chosen: Recitation,
  scope: PlayScope,
  start: Place,
  alternative?: (chosen: Recitation, segments: readonly Segment[]) => Recitation | null,
): Recitation | null {
  const recitation = scopeRecording(chosen, scope, start, alternative);
  if (!recitation) return null;
  const { items, fromAyah } = scopeItems(recitation, scope, start);
  const first = items[0];
  if (!first) return null;
  const state = get();
  const playing = currentItem(state);
  set({ autoAdvance: scope === 'quran' });
  // This whole Surah is already in the player: go to the Ayah without loading the file again.
  if (
    fromAyah !== undefined &&
    items.length === 1 &&
    playing &&
    !isPartial(playing) &&
    playing.surah === first.surah &&
    playing.recitation.code === recitation.code &&
    !restored &&
    state.status !== 'error'
  ) {
    set({ queue: [playing], index: 0 });
    playFromAyah(fromAyah);
    save();
    return recitation;
  }
  set({ queue: items, index: 0 });
  load(first, { autoplay: true, fromAyah });
  save();
  return recitation;
}

/** Adds a selection's items to the end of the queue (plays them if nothing is queued). */
export function enqueueItems(items: QueueItem[]) {
  if (items.length === 0) return;
  if (get().queue.length === 0) return playItems(items);
  set({ queue: [...get().queue, ...items] });
  save();
}

function playFromAyah(ayah: number) {
  const item = currentItem(get());
  if (!item || !inItem(item, ayah)) return;
  const state = get();
  ended = false;
  if ((state.sync === 'timings' || state.sync === 'lost') && timings) {
    const start = timingOf(timings, startOf(item.surah, ayah)) ?? timingOf(timings, ayah);
    if (!start) return;
    loopAyah = ayah;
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
  if (ended) return load(item, { autoplay: true });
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
  loopAyah = null;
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
  loopAyah = target.ayah >= 1 ? target.ayah : null;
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
  // A repeated Ayah moves along with it, as with "Next Ayah".
  loopAyah = ayah;
  ended = false;
  moveTo(target.start / 1000);
  tick();
  return true;
}

export const stepSurah = (step: 1 | -1) => advance(step, false);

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

export function setRepeat(repeat: RepeatMode) {
  set({ repeat });
  loopAyah = repeat === 'ayah' ? get().current : null;
  save();
}

export function setAutoAdvance(autoAdvance: boolean) {
  set({ autoAdvance });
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
  set({
    queue: [],
    index: -1,
    status: 'idle',
    current: null,
    position: 0,
    duration: 0,
    buffered: 0,
    span: null,
    notice: null,
    error: null,
    sync: 'loading',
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
  const { queue, index, position, ayah, volume, muted, speed, repeat, autoAdvance } = session;
  set({ volume, muted, speed, repeat, autoAdvance });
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
