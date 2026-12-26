'use client';

import { ChevronDown, Film, Play, Square, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { ReciterAvatar } from '@/components/reciters/reciter-avatar';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SegmentedControl } from '@/components/ui/segmented';
import { Switch } from '@/components/ui/switch';
import type { Locale } from '@/i18n/routing';
import { fetchSurahEdition } from '@/lib/alquran';
import { cx } from '@/lib/cx';
import { ayahCountOf, unitOf } from '@/lib/divisions';
import { formatDuration, formatNumber } from '@/lib/format';
import { pageOf } from '@/lib/mushaf';
import { reciterPhoto } from '@/lib/reciter-photos';
import { canFindAyah, type Recitation } from '@/lib/reciters';
import { type Ambience, type Bed, NATURE, NOISES } from '@/lib/share/ambience';
import type { AyahSound } from '@/lib/share/audio';
import type { Listening } from '@/lib/share/bed';
import { firstLook, keepLook, keptLook, type VideoLook } from '@/lib/share/look';
import { GROUNDS, MOOD_PALETTES, MOODS, type Mood } from '@/lib/share/palettes';
import {
  type Place,
  PORTRAITS,
  type Portrait,
  placeOf,
  placesOf,
  VIDEO_SHAPES,
  type VideoShape,
} from '@/lib/share/plan';
import type { Captions, SceneRequest, Still } from '@/lib/share/scene';
import type { VideoSupport } from '@/lib/share/video';
import { getAppliedTheme } from '@/lib/theme';
import { type Edition, translationLanguages, translations } from '@/lib/translations';
import { type Catalog, useCatalog } from '@/lib/use-catalog';
import { loadedEngine } from '@/stores/player';
import { usePreferences } from '@/stores/preferences';
import {
  Actions,
  FileActions,
  type FrameProps,
  fieldClasses,
  icon,
  type PanelProps,
  Stage,
  small,
  stageMedia,
  useMade,
} from './share-parts';

/** The longest video, in minutes (lib/share/audio.ts LONGEST), as the notes say it. */
const LONGEST_MINUTES = 3;

/** The recording a video's sound comes from: the listener's, or the nearest that is exact. */
function recordingFor(catalog: Catalog, saved: string | null, surah: number): Recitation | null {
  const fits = (r: Recitation) => canFindAyah(r, surah);
  const chosen = catalog.resolveRecitation(saved);
  if (fits(chosen)) return chosen;
  return (
    catalog.recitations.find((r) => r.reciter.code === chosen.reciter.code && fits(r)) ??
    (fits(catalog.defaultRecitation) ? catalog.defaultRecitation : null)
  );
}

/** The level a sound begins at when it is turned on. */
const FIRST_LEVEL = 0.6;
type Beds = Record<Ambience, { on: boolean; level: number }>;
const NO_BEDS = Object.fromEntries(
  [...NOISES, ...NATURE].map((kind) => [kind, { on: false, level: FIRST_LEVEL }]),
) as Beds;
const bedOf = (beds: Beds): Bed =>
  Object.fromEntries(
    Object.entries(beds).flatMap(([kind, { on, level }]) => (on ? [[kind, level]] : [])),
  );

/**
 * The sounds a video may have under its recitation, all off at first (the owner's twenty-seventh
 * pass): each with a switch and its own level, and a way to hear them with the recitation.
 */
function SoundBed({
  beds,
  onChange,
  getSound,
  onNote,
  busy,
}: {
  beds: Beds;
  onChange: (beds: Beds) => void;
  getSound: (signal: AbortSignal) => Promise<AyahSound>;
  onNote: (note: string) => void;
  busy: boolean;
}) {
  const t = useTranslations('Share');
  const locale = useLocale() as Locale;
  const listening = useRef<Listening | null>(null);
  const [state, setState] = useState<'quiet' | 'loading' | 'playing'>('quiet');
  const on = [...NOISES, ...NATURE].filter((kind) => beds[kind].on);
  const stop = () => {
    listening.current?.stop();
    listening.current = null;
  };
  // A video being made, or the panel left, ends the listening; what was made is let go.
  useEffect(() => {
    if (busy) listening.current?.stop();
  }, [busy]);
  useEffect(
    () => () => {
      listening.current?.stop();
      void import('@/lib/share/bed').then(({ forgetSounds }) => forgetSounds());
    },
    [],
  );
  const change = (kind: Ambience, next: Partial<Beds[Ambience]>) => {
    const all = { ...beds, [kind]: { ...beds[kind], ...next } };
    onChange(all);
    listening.current?.set(bedOf(all));
  };
  const listen = async () => {
    const { listen: begin } = await import('@/lib/share/bed');
    loadedEngine()?.pause();
    const controller = new AbortController();
    setState('loading');
    listening.current = begin(
      () => getSound(controller.signal),
      bedOf(beds),
      () => setState('playing'),
      (error) => {
        controller.abort();
        listening.current = null;
        setState('quiet');
        if (error) onNote(t('listenFailed'));
      },
    );
  };
  return (
    <Fold name="sound" title={t('bed')} chosen={on.map((kind) => t(`sounds.${kind}`))}>
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {([NOISES, NATURE] as const).map((group, i) => (
          <fieldset key={group[0]} className="min-w-0">
            <legend className="text-sm text-ink-muted">{t(i ? 'nature' : 'noises')}</legend>
            {group.map((kind) => (
              <div key={kind} className="mt-1 flex min-h-10 items-center justify-between gap-3">
                <Switch
                  checked={beds[kind].on}
                  onChange={(value) => change(kind, { on: value })}
                  className="text-start"
                >
                  {t(`sounds.${kind}`)}
                </Switch>
                {beds[kind].on && (
                  <input
                    type="range"
                    min={5}
                    max={100}
                    step={5}
                    value={Math.round(beds[kind].level * 100)}
                    onChange={(event) => change(kind, { level: Number(event.target.value) / 100 })}
                    aria-label={t('level', { sound: t(`sounds.${kind}`) })}
                    aria-valuetext={t('percent', {
                      n: formatNumber(Math.round(beds[kind].level * 100), locale),
                    })}
                    className="w-28 min-w-0 accent-accent pointer-coarse:h-9"
                  />
                )}
              </div>
            ))}
          </fieldset>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          size="sm"
          disabled={busy || (!on.length && state === 'quiet')}
          onClick={() => (state === 'quiet' ? void listen() : stop())}
        >
          {state === 'quiet' ? <Play {...small} /> : <Square {...small} />}
          {t(state === 'quiet' ? 'listen' : 'stopListening')}
        </Button>
        <p className="min-w-48 flex-1 text-sm text-ink-muted">
          {state === 'loading' ? t('gettingSound') : t('bedNote')}
        </p>
      </div>
    </Fold>
  );
}

/**
 * Some of a video's options, folded: its line names what is chosen, so the panel is read without
 * opening anything.
 */
function Fold({
  name,
  title,
  chosen,
  children,
}: {
  name: string;
  title: string;
  /** What is on, as its line says it. */
  chosen: readonly string[];
  children: ReactNode;
}) {
  const t = useTranslations('Share');
  return (
    <details data-fold={name} className="group border-t border-rule first:border-t-0">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-sheet px-4 py-2 text-sm [&::-webkit-details-marker]:hidden">
        <span>
          <span className="font-semibold">{title}</span>
          <span className="text-ink-muted">
            {' · '}
            {chosen.length ? chosen.join(t('and')) : t('none')}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          strokeWidth={1.5}
          className="size-5 shrink-0 text-ink-muted transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className="px-4 pt-1 pb-4">{children}</div>
    </details>
  );
}

/**
 * Beside the options, the picture is as tall as leaves its column whole in the window, where it then
 * stays while they scroll.
 */
const PREVIEW = 'rounded-sheet sm:max-h-[max(9rem,calc(92dvh-23rem))]';

/** A mood as a small round sample: its ground, and its ornament's colour around it. */
function Sample({ mood }: { mood: Mood }) {
  const { ground, line } = MOOD_PALETTES[mood];
  const { from, to } =
    mood === 'light' || mood === 'dark' ? { from: ground, to: ground } : GROUNDS[mood];
  return (
    <span
      aria-hidden="true"
      style={{ background: `linear-gradient(${from}, ${to})`, borderColor: line }}
      className="size-4 shrink-0 rounded-full border-2"
    />
  );
}

type Captioned = { state: 'off' | 'loading' | 'ready' | 'error'; captions: Captions | null };

/** The Ayahs' translation, once it is asked for: the whole Surah's, kept while the panel is open. */
function useCaptions(
  surah: number,
  ayahs: readonly { number: number }[],
  edition: Edition | null,
): Captioned & { retry: () => void } {
  const id = edition && `${surah}/${edition.id}`;
  const [texts, setTexts] = useState<Record<string, readonly string[] | 'error'>>({});
  const found = id ? texts[id] : undefined;
  useEffect(() => {
    if (!id || !edition || found) return;
    const controller = new AbortController();
    fetchSurahEdition(surah, edition.id, ayahCountOf(surah), controller.signal)
      .catch(() => 'error' as const)
      .then((all) => {
        if (!controller.signal.aborted) setTexts((before) => ({ ...before, [id]: all }));
      });
    return () => controller.abort();
  }, [id, edition, surah, found]);
  const retry = () => setTexts(({ [id ?? '']: _failed, ...rest }) => rest);
  if (!edition) return { state: 'off', captions: null, retry };
  if (!found) return { state: 'loading', captions: null, retry };
  if (found === 'error') return { state: 'error', captions: null, retry };
  return {
    state: 'ready',
    captions: {
      texts: ayahs.map(({ number }) => found[number - 1] ?? ''),
      language: edition.language,
      direction: edition.direction,
    },
    retry,
  };
}

type Making = { step: 'sound' | 'video'; done: number };
type Problem = {
  kind: 'long' | 'whole' | 'shape' | 'shapeTranslation' | 'network' | 'error';
  ayah?: number;
};

/**
 * A video of the Ayahs (the owner's twenty-first pass), ready to post since the thirty-third: a
 * vertical format clear of the apps' own buttons, an opening and an ending, the names, the reciter's
 * picture, moods and a translation, beside the frame, the words' colours, the waveform and the
 * background sounds it had. What is chosen is kept on this device for the next one.
 */
export default function VideoPanel({
  content,
  file,
  title,
  onNote,
  frame,
  onFrame,
  surah: surahName,
}: PanelProps & FrameProps & { surah: string }) {
  const t = useTranslations('Share');
  const locale = useLocale() as Locale;
  const id = useId();
  const [look, setLook] = useState(() => keptLook(firstLook(getAppliedTheme() === 'dark')));
  // Which of the video's moments its picture shows before it is made: the one just changed.
  const [moment, setMoment] = useState<Still>('ayahs');
  const change = (next: Partial<VideoLook>, shows: Still = 'ayahs') => {
    const all = { ...look, ...next };
    setLook(all);
    keepLook(all);
    setMoment(shows);
  };
  const [beds, setBeds] = useState(NO_BEDS);
  // undefined: not known yet; null: this browser can't make a video.
  const [support, setSupport] = useState<VideoSupport | null | undefined>(undefined);
  const [making, setMaking] = useState<Making | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [made, setMade] = useMade();
  const [poster, setPoster] = useMade();
  const abort = useRef<AbortController | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const catalog = useCatalog();
  const saved = usePreferences((s) => s.recitation);
  const surah = content?.surah ?? 1;
  const recitation = catalog && recordingFor(catalog, saved, surah);
  const chosen = catalog?.resolveRecitation(saved);
  const other = recitation && chosen && recitation.reciter.code !== chosen.reciter.code;
  const reciter = recitation?.reciter[locale] ?? '';
  const photo = reciterPhoto(recitation?.reciter.code);
  const ayahs = content?.ayahs ?? [];
  const edition = translations.find((item) => item.id === look.translation) ?? null;
  const captioned = useCaptions(surah, ayahs, edition);

  useEffect(() => {
    let live = true;
    void import('@/lib/share/video')
      .then(({ videoSupport }) => videoSupport())
      .catch(() => null)
      .then((found) => {
        if (live) setSupport(found);
      });
    return () => {
      live = false;
    };
  }, []);
  // Leaving the video, or the dialog, gives up on one being made.
  useEffect(() => () => abort.current?.abort(), []);

  const [first, last] = [ayahs[0]?.number, ayahs.at(-1)?.number];
  const waiting = edition !== null && captioned.state !== 'ready';
  const scene: SceneRequest | null =
    content && recitation && first && last && !waiting
      ? {
          content,
          look,
          frame,
          words: {
            reciter,
            names: t('names', {
              surah: surahName,
              count: last - first + 1,
              from: formatNumber(first, locale),
              to: formatNumber(last, locale),
            }),
            divisions: ayahs.map(({ number }) =>
              t('division', {
                juz: formatNumber(unitOf('juz', surah, number), locale),
                page: formatNumber(pageOf(surah, number), locale),
              }),
            ),
            clock: (seconds) => formatDuration(seconds, locale),
          },
          photo: photo?.large ?? null,
          captions: captioned.captions,
        }
      : null;

  // Any change makes the video another one: the old one goes, and one being made stops.
  const bed = bedOf(beds);
  const shown = scene ? `${file}|${JSON.stringify(look)}|${frame}|${recitation?.code}` : null;
  const key = shown && `${shown}|${JSON.stringify(bed)}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` names everything the video shows.
  useEffect(() => {
    abort.current?.abort();
    setMade(null);
    setMaking(null);
  }, [key]);
  const tooLong = (ayah: number): Problem => ({
    kind: scene?.captions ? 'shapeTranslation' : 'shape',
    ayah,
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `shown` names everything the picture shows.
  useEffect(() => {
    setProblem(null);
    if (!scene) return;
    let live = true;
    void (async () => {
      const { AyahTooLongError, stillOf } = await import('@/lib/share/video');
      try {
        const blob = await stillOf(scene, moment);
        if (live) setPoster(blob);
      } catch (error) {
        if (!live) return;
        setPoster(null);
        setProblem(error instanceof AyahTooLongError ? tooLong(error.ayah) : { kind: 'error' });
      }
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [shown, moment]);

  // Whether the recording's own word times are published for every one of these Ayahs: known before
  // the video is made, and said, since an estimate is not the same thing. null: not known yet.
  const [published, setPublished] = useState<boolean | null>(null);
  const spoken = look.byWord && content && recitation ? `${file}|${recitation.code}` : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `spoken` names the Ayahs and the recording.
  useEffect(() => {
    setPublished(null);
    if (!spoken || !content || !recitation || !first || !last) return;
    let live = true;
    void import('@/lib/share/word-times')
      .then(async ({ fetchWords, fits }) => {
        const words = await fetchWords(recitation, content.surah, first, last);
        return content.ayahs.every(({ number, text }) => fits(words?.get(number), text));
      })
      .catch(() => false)
      .then((found) => {
        if (live) setPublished(found);
      });
    return () => {
      live = false;
    };
  }, [spoken]);

  // The recitation is kept while the panel is open: hearing it, then making a video or two of it,
  // asks for it once.
  const kept = useRef<{ of: string; sound: AyahSound } | null>(null);
  const getSound = async (signal: AbortSignal): Promise<AyahSound> => {
    const { ayahSound } = await import('@/lib/share/audio');
    if (!content || !recitation || !first || !last) throw new Error('share: nothing to recite');
    const of = `${file}|${recitation.code}`;
    if (kept.current?.of !== of) {
      const sound = await ayahSound(recitation, content.surah, first, last, signal);
      kept.current = { of, sound };
      // Another copy of the recitation stood in for the one the times are of.
      if (!sound.words?.size) setPublished(false);
    }
    return kept.current.sound;
  };

  const make = async () => {
    if (!scene || !support) return;
    const controller = new AbortController();
    abort.current = controller;
    setProblem(null);
    setMade(null);
    setMaking({ step: 'sound', done: 0 });
    const { AyahTooLongError, makeVideo, TooLongError, WholeTooLongError } = await import(
      '@/lib/share/video'
    );
    try {
      const blob = await makeVideo({
        ...scene,
        getSound,
        bed,
        support,
        signal: controller.signal,
        onProgress: (step, done) => {
          if (!controller.signal.aborted) setMaking({ step, done });
        },
      });
      if (controller.signal.aborted) return;
      setMade(blob);
      onNote(t('videoReady'));
      // It stands where its picture did: on a phone, above the options just used.
      stage.current?.scrollIntoView({ block: 'nearest' });
    } catch (error) {
      if (controller.signal.aborted) return;
      setProblem(
        error instanceof TooLongError
          ? { kind: 'long' }
          : error instanceof WholeTooLongError
            ? { kind: 'whole' }
            : error instanceof AyahTooLongError
              ? tooLong(error.ayah)
              : error instanceof TypeError
                ? { kind: 'network' }
                : { kind: 'error' },
      );
    }
    setMaking(null);
  };

  if (support === null || (catalog && !recitation)) {
    return <Notice kind="info">{t(support === null ? 'videoNone' : 'videoNoRecording')}</Notice>;
  }
  const percent = making ? Math.round(making.done * 100) : 0;
  const stills = (['opening', 'ayahs', 'ending'] as const).filter(
    (still) => still === 'ayahs' || look[still],
  );
  const toggle = (name: Toggle, label: string, shows?: Still) => (
    <Switch
      checked={look[name]}
      onChange={(on) => change({ [name]: on }, on ? shows : undefined)}
      className="min-h-10 text-start"
    >
      {label}
    </Switch>
  );
  const onAmong = (names: readonly [Toggle, string][]) =>
    names.flatMap(([name, label]) => (look[name] ? [label] : []));
  const beats = [
    ['opening', t('opening')],
    ['ending', t('ending')],
  ] as const satisfies [Toggle, string][];
  const hud = [
    ['names', t('showNames')],
    ['division', t('showDivision')],
    ['wave', t('wave')],
    ['bar', t('bar')],
    ['left', t('left')],
    ['mark', t('mark')],
  ] as const satisfies [Toggle, string][];
  const place = placeOf(look.portrait, look.place);
  return (
    <>
      <div className="sm:grid sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:items-start sm:gap-6 md:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
        <div
          ref={stage}
          className="sm:[@media(height>=34rem)]:sticky sm:[@media(height>=34rem)]:top-0"
        >
          <Stage busy={making !== null}>
            {made ? (
              // biome-ignore lint/a11y/useMediaCaption: the Ayahs are in the picture as they are recited.
              <video
                data-share-video
                src={made.url}
                controls
                playsInline
                aria-label={t('videoAlt', { title, reciter })}
                className={cx(stageMedia, PREVIEW)}
              />
            ) : poster ? (
              // biome-ignore lint/performance/noImgElement: a picture just made here, from a blob.
              <img
                data-share-still={moment}
                src={poster.url}
                alt={t('stillAlt', { title })}
                className={cx(stageMedia, PREVIEW, making && 'opacity-60')}
              />
            ) : (
              <p className="text-sm text-ink-muted">
                {problem ? '' : t(captioned.state === 'loading' ? 'translationLoading' : 'drawing')}
              </p>
            )}
          </Stage>
          {stills.length > 1 && !made && (
            <div className="mt-2">
              <SegmentedControl<Still>
                legend={t('show')}
                name={`${id}-still`}
                fill
                value={stills.includes(moment) ? moment : 'ayahs'}
                onChange={setMoment}
                options={stills.map((value) => ({ value, label: t(`stills.${value}`) }))}
              />
            </div>
          )}
          {recitation && (
            <p className="mt-3 flex items-center gap-2.5 text-sm">
              <ReciterAvatar code={recitation.reciter.code} name={reciter} size="sm" />
              <span>
                <span className="font-semibold">{reciter}</span>
                <span className="block text-ink-muted">
                  {other
                    ? t('otherReciter', { reciter: chosen.reciter[locale] })
                    : t('reciterNote')}
                </span>
              </span>
            </p>
          )}
        </div>
        <div className="min-w-0 max-sm:mt-4">
          <SegmentedControl<VideoShape>
            legend={t('shape')}
            name={`${id}-shape`}
            showLegend
            value={look.shape}
            onChange={(shape) => change({ shape }, moment)}
            options={VIDEO_SHAPES.map((value) => ({ value, label: t(`shapes.${value}`) }))}
          />
          {look.shape === 'reel' && (
            <p className="mt-1.5 text-sm text-ink-muted">{t('reelNote')}</p>
          )}
          <div className="mt-4">
            <SegmentedControl<Mood>
              legend={t('mood')}
              name={`${id}-mood`}
              showLegend
              value={look.mood}
              onChange={(mood) => change({ mood }, moment)}
              options={MOODS.map((value) => ({
                value,
                label: t(`moods.${value}`),
                icon: <Sample mood={value} />,
              }))}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1">
            {toggle('byWord', t('byWord'))}
            {toggle('motion', t('motion'))}
            <Switch checked={frame} onChange={onFrame} className="min-h-10">
              {t('frame')}
            </Switch>
          </div>
          <div className="mt-3 rounded-sheet border border-rule">
            <Fold name="beats" title={t('beats')} chosen={onAmong(beats)}>
              {beats.map(([name, label]) => (
                <div key={name}>
                  {toggle(name, label, name)}
                  <p className="mb-2 text-sm text-ink-muted">{t(`${name}Note`)}</p>
                </div>
              ))}
            </Fold>
            <Fold name="hud" title={t('hud')} chosen={onAmong(hud)}>
              <div className="grid gap-x-6 sm:grid-cols-2">
                {hud.map(([name, label]) => (
                  <div key={name}>{toggle(name, label)}</div>
                ))}
              </div>
              {(look.wave || look.bar || look.left) && !made && (
                <p className="mt-1 text-sm text-ink-muted">{t('hudNote')}</p>
              )}
            </Fold>
            <Fold
              name="portrait"
              title={t('portrait')}
              chosen={
                look.portrait === 'none'
                  ? []
                  : [t(`portraits.${look.portrait}`), t(`places.${place}`)]
              }
            >
              <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
                <SegmentedControl<Portrait>
                  legend={t('portrait')}
                  name={`${id}-portrait`}
                  value={look.portrait}
                  onChange={(portrait) => change({ portrait })}
                  options={PORTRAITS.map((value) => ({ value, label: t(`portraits.${value}`) }))}
                />
                {look.portrait !== 'none' && (
                  <label className="flex items-center gap-2 text-sm text-ink-muted">
                    {t('place')}
                    <select
                      value={place}
                      onChange={(event) => change({ place: event.target.value as Place })}
                      className={fieldClasses}
                    >
                      {placesOf(look.portrait).map((value) => (
                        <option key={value} value={value}>
                          {t(`places.${value}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              {recitation && !photo && look.portrait !== 'none' && (
                <p className="mt-2 text-sm text-ink-muted">{t('noPhoto', { reciter })}</p>
              )}
            </Fold>
            <Fold
              name="translation"
              title={t('translation')}
              chosen={edition ? [edition.translator] : []}
            >
              <select
                aria-label={t('translation')}
                value={edition?.id ?? ''}
                onChange={(event) => change({ translation: event.target.value || null })}
                className={cx(fieldClasses, 'w-full')}
              >
                <option value="">{t('portraits.none')}</option>
                {translationLanguages.map((language) => (
                  <optgroup key={language.code} label={language.name[locale]}>
                    {translations
                      .filter((item) => item.language === language.code)
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.translator}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
              {captioned.state === 'error' ? (
                <p role="alert" className="mt-2 flex items-center gap-3 text-sm text-danger">
                  {t('translationError')}
                  <Button size="sm" onClick={captioned.retry}>
                    {t('retry')}
                  </Button>
                </p>
              ) : (
                <p className="mt-2 text-sm text-ink-muted">{t('translationNote')}</p>
              )}
            </Fold>
            <SoundBed
              beds={beds}
              onChange={setBeds}
              getSound={getSound}
              onNote={onNote}
              busy={making !== null}
            />
          </div>
          <div className="mt-3 space-y-1 text-sm text-ink-muted">
            {look.byWord && published !== null && (
              <p>{t(published ? 'wordsPublished' : 'wordsEstimated')}</p>
            )}
            <p>{t('videoNote', { minutes: formatNumber(LONGEST_MINUTES, locale) })}</p>
            {support?.way === 'recorder' && <p>{t('videoRealTime')}</p>}
            {support && support.container === 'webm' && <p>{t('videoWebm')}</p>}
            {support && support.container === 'mp4' && support.sound === 'opus' && (
              <p>{t('videoOpus')}</p>
            )}
          </div>
          {problem && (
            <p role="alert" className="mt-3 text-sm text-danger">
              {t(`problems.${problem.kind}`, {
                minutes: formatNumber(LONGEST_MINUTES, locale),
                ayah: formatNumber(problem.ayah ?? 0, locale),
              })}
            </p>
          )}
        </div>
      </div>
      <Actions>
        {making ? (
          <>
            <Button
              onClick={() => {
                abort.current?.abort();
                setMaking(null);
                onNote(t('videoStopped'));
              }}
            >
              <X aria-hidden="true" strokeWidth={1.5} className={icon} />
              {t('cancel')}
            </Button>
            <span className="flex min-w-48 flex-1 items-center gap-3 text-sm text-ink-muted">
              <progress
                aria-label={t('making')}
                max={100}
                value={making.step === 'sound' ? undefined : percent}
                className="h-1.5 min-w-0 flex-1 accent-(--accent)"
              />
              <span className="tabular-nums">
                {making.step === 'sound'
                  ? t('gettingSound')
                  : t('percent', { n: formatNumber(percent, locale) })}
              </span>
            </span>
          </>
        ) : made ? (
          <FileActions
            made={made}
            name={`${file}.${made.blob.type.includes('webm') ? 'webm' : 'mp4'}`}
            title={title}
            onNote={onNote}
          />
        ) : (
          <Button
            variant="primary"
            disabled={!scene || !support || problem?.kind.startsWith('shape')}
            onClick={() => void make()}
          >
            <Film aria-hidden="true" strokeWidth={1.5} className={icon} />
            {t('make')}
          </Button>
        )}
      </Actions>
    </>
  );
}

/** The look's choices that are only on or off. */
type Toggle = {
  [Name in keyof VideoLook]: VideoLook[Name] extends boolean ? Name : never;
}[keyof VideoLook];
