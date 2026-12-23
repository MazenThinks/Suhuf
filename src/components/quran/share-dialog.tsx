'use client';

import {
  ChevronDown,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  Link2,
  Play,
  Share2,
  Square,
  Type,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { ReciterAvatar } from '@/components/reciters/reciter-avatar';
import { Button, IconButton } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SegmentedControl } from '@/components/ui/segmented';
import { Switch } from '@/components/ui/switch';
import type { Locale } from '@/i18n/routing';
import type { AyahSpan } from '@/lib/ayah-selection';
import { ayahPath } from '@/lib/ayah-share';
import { cx } from '@/lib/cx';
import { ayahCountOf } from '@/lib/divisions';
import { formatNumber, surahName } from '@/lib/format';
import { ayahOnPage, pageOf } from '@/lib/mushaf';
import { getPage, loadPage, useMushafPages } from '@/lib/mushaf-store';
import { canFindAyah, type Recitation } from '@/lib/reciters';
import { type Ambience, type Bed, NATURE, NOISES } from '@/lib/share/ambience';
import type { AyahSound } from '@/lib/share/audio';
import type { Listening } from '@/lib/share/bed';
import type { CardContent, CardShape, CardTheme } from '@/lib/share/card';
import { quoteAyahs } from '@/lib/share/text';
import type { VideoSupport } from '@/lib/share/video';
import { surahs } from '@/lib/surah-list';
import { getAppliedTheme } from '@/lib/theme';
import { type Catalog, useCatalog } from '@/lib/use-catalog';
import { loadedEngine } from '@/stores/player';
import { usePreferences } from '@/stores/preferences';

/** The longest video, in minutes (lib/share/audio.ts LONGEST), as the notes say it. */
const LONGEST_MINUTES = 3;

type Kind = 'text' | 'photo' | 'video';

const icon = 'size-5';
const fieldClasses =
  'h-9 min-w-16 pointer-coarse:h-11 rounded-control border border-rule bg-paper-raised px-2 text-sm text-ink';

/** A made picture or video, ready to save: its bytes and an address to show it from. */
type Made = { blob: Blob; url: string };

function save(url: string, name: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
}

/** Whether the system's share sheet takes this file. */
function canShareFile(file: File): boolean {
  try {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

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

/**
 * Share some Ayahs of one Surah (the owner's twenty-first pass) as text, as a picture, or as a
 * short video with the reciter's voice. Everything is made here, in the browser: nothing is
 * uploaded, and what this browser can't make it says so. Loaded the first time it is opened.
 */
export default function ShareDialog({ span, onClose }: { span: AyahSpan; onClose: () => void }) {
  const t = useTranslations('Share');
  const locale = useLocale() as Locale;
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const surah = span.from[0];
  const total = ayahCountOf(surah);
  // One Surah to a card: a selection that goes on into the next is taken to this one's end.
  const cut = span.to[0] !== surah;
  const [from, setFrom] = useState(span.from[1]);
  const [to, setTo] = useState(cut ? total : span.to[1]);
  const [kind, setKind] = useState<Kind>('text');
  // The rounded frame: one choice for the picture and the video, kept as one goes between them.
  const [frame, setFrame] = useState(true);
  // What was just done, said in the dialog (a toast would be behind it).
  const [note, setNote] = useState('');

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // The Ayahs' own text, from the pages they are on.
  useMushafPages();
  const [failed, setFailed] = useState(false);
  const texts: { number: number; text: string }[] = [];
  let bismillah: string | null = null;
  let missing: number | null = null;
  for (let ayah = from; ayah <= to; ayah++) {
    const page = getPage(pageOf(surah, ayah));
    const found = page ? ayahOnPage(page, surah, ayah) : null;
    if (!found) {
      missing ??= pageOf(surah, ayah);
      continue;
    }
    if (found.bismillah) bismillah = found.bismillah;
    texts.push({ number: ayah, text: found.text });
  }
  useEffect(() => {
    if (missing === null) return;
    let live = true;
    setFailed(false);
    loadPage(missing).catch(() => {
      if (live) setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [missing]);

  const meta = surahs[surah - 1];
  const name = meta ? surahName(meta, locale) : String(surah);
  const numbers =
    from === to
      ? formatNumber(from, locale)
      : `${formatNumber(from, locale)}–${formatNumber(to, locale)}`;
  const content: CardContent | null = missing === null ? { surah, bismillah, ayahs: texts } : null;
  const file = `suhuf-${surah}-${from}${from === to ? '' : `-${to}`}`;
  const title = `${name} ${numbers}`;
  const link = () => new URL(ayahPath(locale, surah, from), window.location.origin).href;

  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNote(done);
    } catch {
      setNote(t('copyFailed'));
    }
  };

  const end = (side: 'from' | 'to') => (
    <label className="flex items-center gap-2 text-sm text-ink-muted">
      {t(side)}
      <select
        value={side === 'from' ? from : to}
        onChange={(event) => {
          const n = Number(event.target.value);
          setNote('');
          if (side === 'from') {
            setFrom(n);
            if (n > to) setTo(n);
          } else {
            setTo(n);
            if (n < from) setFrom(n);
          }
        }}
        className={fieldClasses}
      >
        {Array.from({ length: total }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>
            {formatNumber(n, locale)}
          </option>
        ))}
      </select>
    </label>
  );

  const shared = { content, file, title, onNote: setNote };
  return (
    <dialog
      ref={ref}
      data-share-dialog
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      className="m-auto max-h-[92dvh] w-[min(44rem,calc(100vw-1.5rem))] rounded-sheet border border-rule bg-paper p-0 text-ink shadow-float backdrop:bg-ink/40"
    >
      <div className="flex max-h-[92dvh] flex-col">
        <header className="flex items-start justify-between gap-3 px-5 pt-3">
          <h2 id={`${id}-title`} className="pt-1.5 text-lg font-semibold">
            {t('title', { surah: name })}
          </h2>
          <IconButton
            label={t('close')}
            onClick={() => ref.current?.close()}
            icon={<X aria-hidden="true" strokeWidth={1.5} className={icon} />}
          />
        </header>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-rule px-5 pt-2 pb-3">
          <SegmentedControl<Kind>
            legend={t('kind')}
            name={`${id}-kind`}
            fill="phone"
            value={kind}
            onChange={(value) => {
              setKind(value);
              setNote('');
            }}
            options={[
              { value: 'text', label: t('kinds.text'), icon: <Type {...small} /> },
              { value: 'photo', label: t('kinds.photo'), icon: <ImageIcon {...small} /> },
              { value: 'video', label: t('kinds.video'), icon: <Film {...small} /> },
            ]}
          />
          <fieldset className="flex items-center gap-4">
            <legend className="sr-only">{t('ayahs')}</legend>
            {end('from')}
            {end('to')}
          </fieldset>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {cut && <p className="mb-3 text-sm text-ink-muted">{t('oneSurah', { surah: name })}</p>}
          {failed ? (
            <Notice
              kind="error"
              action={
                <Button
                  size="sm"
                  onClick={() => {
                    setFailed(false);
                    if (missing !== null) loadPage(missing).catch(() => setFailed(true));
                  }}
                >
                  {t('retry')}
                </Button>
              }
            >
              {t('textError')}
            </Notice>
          ) : kind === 'text' ? (
            <TextPanel
              quote={content ? quoteAyahs(content.ayahs, `${name}: ${numbers}`) : null}
              link={link}
              copy={copy}
              title={title}
              onNote={setNote}
            />
          ) : kind === 'photo' ? (
            <PhotoPanel {...shared} frame={frame} onFrame={setFrame} />
          ) : (
            <VideoPanel {...shared} frame={frame} onFrame={setFrame} />
          )}
        </div>
        <p
          role="status"
          className="min-h-9 border-t border-rule px-5 py-2 text-sm text-ink-muted empty:border-transparent"
        >
          {note}
        </p>
      </div>
    </dialog>
  );
}

const small = { 'aria-hidden': true, strokeWidth: 1.5, className: 'size-4' } as const;

/** The buttons under what is shared: the leading one, then the rest. */
function Actions({ children }: { children: ReactNode }) {
  return (
    <div className="sticky -bottom-4 -mx-5 mt-4 -mb-4 flex flex-wrap gap-2 bg-paper px-5 py-3">
      {children}
    </div>
  );
}

function TextPanel({
  quote,
  link,
  copy,
  title,
  onNote,
}: {
  quote: string | null;
  link: () => string;
  copy: (text: string, done: string) => Promise<void>;
  title: string;
  onNote: (note: string) => void;
}) {
  const t = useTranslations('Share');
  // The Ayahs in the Mushaf's face, the reference in the interface's, as one line of text.
  const at = quote ? quote.lastIndexOf('[') : 0;
  const share = async () => {
    try {
      await navigator.share({ title, text: quote ?? '', url: link() });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) onNote(t('shareFailed'));
    }
  };
  return (
    <>
      <p
        data-share-text
        dir="rtl"
        className="max-h-[46dvh] overflow-y-auto rounded-sheet border border-rule bg-paper-raised px-5 py-3"
      >
        <span lang="ar" className="quran-text">
          {quote?.slice(0, at)}
        </span>
        {/* Kept whole: broken at the hyphen in "Al-Baqara", its brackets would part. */}
        <span className="inline-block text-ink-muted">{quote?.slice(at)}</span>
      </p>
      <p className="mt-2 text-sm text-ink-muted">{t('textNote')}</p>
      <Actions>
        <Button
          variant="primary"
          disabled={!quote}
          onClick={() => void copy(quote ?? '', t('textCopied'))}
        >
          <Copy aria-hidden="true" strokeWidth={1.5} className={icon} />
          {t('copyText')}
        </Button>
        <Button onClick={() => void copy(link(), t('linkCopied'))}>
          <Link2 aria-hidden="true" strokeWidth={1.5} className={icon} />
          {t('copyLink')}
        </Button>
        {typeof navigator.share === 'function' && (
          <Button disabled={!quote} onClick={() => void share()}>
            <Share2 aria-hidden="true" strokeWidth={1.5} className={icon} />
            {t('shareVia')}
          </Button>
        )}
      </Actions>
    </>
  );
}

type PanelProps = {
  content: CardContent | null;
  /** The file's name, without its ending. */
  file: string;
  title: string;
  onNote: (note: string) => void;
};

/** A blob and its address, let go when another takes its place. */
function useMade(): [Made | null, (blob: Blob | null) => void] {
  const [made, setMade] = useState<Made | null>(null);
  const url = made?.url;
  useEffect(() => {
    if (url) return () => URL.revokeObjectURL(url);
  }, [url]);
  return [made, (blob) => setMade(blob && { blob, url: URL.createObjectURL(blob) })];
}

/** Save the file, and give it to the system's share sheet where that takes it. */
function FileActions({
  made,
  name,
  title,
  onNote,
  children,
}: {
  made: Made | null;
  name: string;
  title: string;
  onNote: (note: string) => void;
  children?: ReactNode;
}) {
  const t = useTranslations('Share');
  const file = made && new File([made.blob], name, { type: made.blob.type });
  return (
    <>
      <Button
        variant="primary"
        disabled={!made}
        onClick={() => {
          if (!made) return;
          save(made.url, name);
          onNote(t('saved', { file: name }));
        }}
      >
        <Download aria-hidden="true" strokeWidth={1.5} className={icon} />
        {t('save')}
      </Button>
      {file && canShareFile(file) && (
        <Button
          onClick={() => {
            navigator.share({ files: [file], title }).catch((error: unknown) => {
              if (!(error instanceof DOMException && error.name === 'AbortError'))
                onNote(t('shareFailed'));
            });
          }}
        >
          <Share2 aria-hidden="true" strokeWidth={1.5} className={icon} />
          {t('shareVia')}
        </Button>
      )}
      {children}
    </>
  );
}

function ThemeControl({
  name,
  value,
  onChange,
}: {
  name: string;
  value: CardTheme;
  onChange: (theme: CardTheme) => void;
}) {
  const t = useTranslations('Share');
  return (
    <SegmentedControl<CardTheme>
      legend={t('theme')}
      name={name}
      showLegend
      value={value}
      onChange={onChange}
      options={[
        { value: 'light', label: t('themes.light') },
        { value: 'dark', label: t('themes.dark') },
      ]}
    />
  );
}

type FrameProps = { frame: boolean; onFrame: (frame: boolean) => void };

/** Where the picture or the video shows, at its own shape, on a quiet ground. */
function Stage({ children, busy }: { children: ReactNode; busy: boolean }) {
  return (
    <div
      aria-busy={busy}
      className="flex min-h-48 items-center justify-center rounded-sheet border border-rule bg-paper-sunken p-3"
    >
      {children}
    </div>
  );
}
const stageMedia = 'max-h-[40dvh] max-w-full shadow-drop';

function PhotoPanel({ content, file, title, onNote, frame, onFrame }: PanelProps & FrameProps) {
  const t = useTranslations('Share');
  const id = useId();
  const [shape, setShape] = useState<CardShape>('wide');
  const [theme, setTheme] = useState<CardTheme>(getAppliedTheme);
  const [mark, setMark] = useState(true);
  const [state, setState] = useState<'drawing' | 'ready' | 'long' | 'error'>('drawing');
  const [made, setMade] = useMade();
  const key = content ? `${file}|${shape}|${theme}|${frame}|${mark}` : null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` names everything the card shows.
  useEffect(() => {
    if (!content) return;
    let live = true;
    setState('drawing');
    void (async () => {
      try {
        const { drawCard, pngOf } = await import('@/lib/share/card');
        const card = await drawCard(content, { mark }, { shape, theme, frame });
        const blob = card && (await pngOf(card.canvas));
        if (!live) return;
        setMade(blob);
        setState(blob ? 'ready' : 'long');
      } catch {
        if (live) setState('error');
      }
    })();
    return () => {
      live = false;
    };
  }, [key]);

  const ready = state === 'ready' ? made : null;
  const copyImage = async () => {
    if (!ready) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': ready.blob })]);
      onNote(t('imageCopied'));
    } catch {
      onNote(t('copyFailed'));
    }
  };
  return (
    <>
      <Stage busy={state === 'drawing'}>
        {state === 'long' ? (
          <p className="max-w-sm text-center text-sm text-ink-muted">{t('photoLong')}</p>
        ) : state === 'error' ? (
          <p className="text-sm text-danger">{t('photoError')}</p>
        ) : made ? (
          // biome-ignore lint/performance/noImgElement: a picture just made here, from a blob.
          <img
            data-share-photo
            src={made.url}
            alt={t('photoAlt', { title })}
            className={cx(stageMedia, 'rounded-control', state === 'drawing' && 'opacity-60')}
          />
        ) : (
          <p className="text-sm text-ink-muted">{t('drawing')}</p>
        )}
      </Stage>
      <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-3">
        <SegmentedControl<CardShape>
          legend={t('shape')}
          name={`${id}-shape`}
          showLegend
          value={shape}
          onChange={setShape}
          options={[
            { value: 'wide', label: t('shapes.wide') },
            { value: 'square', label: t('shapes.square') },
            { value: 'story', label: t('shapes.story') },
          ]}
        />
        <ThemeControl name={`${id}-theme`} value={theme} onChange={setTheme} />
        <Switch checked={frame} onChange={onFrame} className="min-h-10">
          {t('frame')}
        </Switch>
        <Switch checked={mark} onChange={setMark} className="min-h-10">
          {t('mark')}
        </Switch>
      </div>
      <Actions>
        <FileActions made={ready} name={`${file}.png`} title={title} onNote={onNote}>
          {typeof ClipboardItem !== 'undefined' && (
            <Button disabled={!ready} onClick={() => void copyImage()}>
              <Copy aria-hidden="true" strokeWidth={1.5} className={icon} />
              {t('copyImage')}
            </Button>
          )}
        </FileActions>
      </Actions>
    </>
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
    <details data-sound-bed className="group mt-4 rounded-sheet border border-rule">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-sheet px-4 py-2.5 text-sm [&::-webkit-details-marker]:hidden">
        <span>
          <span className="font-semibold">{t('bed')}</span>
          <span className="text-ink-muted">
            {' · '}
            {on.length ? on.map((kind) => t(`sounds.${kind}`)).join(t('and')) : t('bedOff')}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          strokeWidth={1.5}
          className="size-5 shrink-0 text-ink-muted transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className="border-t border-rule px-4 pt-3 pb-4">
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
                      onChange={(event) =>
                        change(kind, { level: Number(event.target.value) / 100 })
                      }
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
      </div>
    </details>
  );
}

type Making = { step: 'sound' | 'video'; done: number };
type Problem = { kind: 'long' | 'shape' | 'network' | 'error'; ayah?: number };

function VideoPanel({ content, file, title, onNote, frame, onFrame }: PanelProps & FrameProps) {
  const t = useTranslations('Share');
  const locale = useLocale() as Locale;
  const id = useId();
  const [shape, setShape] = useState<Exclude<CardShape, 'wide'>>('square');
  const [theme, setTheme] = useState<CardTheme>(getAppliedTheme);
  const [mark, setMark] = useState(true);
  const [wave, setWave] = useState(true);
  const [byWord, setByWord] = useState(true);
  const [beds, setBeds] = useState(NO_BEDS);
  // undefined: not known yet; null: this browser can't make a video.
  const [support, setSupport] = useState<VideoSupport | null | undefined>(undefined);
  const [making, setMaking] = useState<Making | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [made, setMade] = useMade();
  const [poster, setPoster] = useMade();
  const abort = useRef<AbortController | null>(null);
  const catalog = useCatalog();
  const saved = usePreferences((s) => s.recitation);
  const surah = content?.surah ?? 1;
  const recitation = catalog && recordingFor(catalog, saved, surah);
  const chosen = catalog?.resolveRecitation(saved);
  const other = recitation && chosen && recitation.reciter.code !== chosen.reciter.code;
  const reciter = recitation?.reciter[locale] ?? '';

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

  // Any change makes the video another one: the old one goes, and one being made stops.
  const bed = bedOf(beds);
  const look = content
    ? `${file}|${shape}|${theme}|${frame}|${mark}|${byWord}|${recitation?.code}`
    : null;
  const key = look && `${look}|${wave}|${JSON.stringify(bed)}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` names everything the video shows.
  useEffect(() => {
    abort.current?.abort();
    setMade(null);
    setMaking(null);
  }, [key]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `look` names everything the picture shows.
  useEffect(() => {
    setProblem(null);
    if (!content || !recitation) return;
    let live = true;
    void (async () => {
      const { contextOf, drawCard, pngOf } = await import('@/lib/share/card');
      const first = content.ayahs.slice(0, 1);
      const footer = { mark, reciter };
      const card = await drawCard({ ...content, bismillah: null, ayahs: first }, footer, {
        shape,
        theme,
        frame,
        forVideo: true,
      });
      // Its first words as they are when they are recited.
      if (card && byWord) card.recite(contextOf(card.canvas), { now: 1, reached: 1 });
      const blob = card && (await pngOf(card.canvas));
      if (!live) return;
      setPoster(blob);
      if (!blob) setProblem({ kind: 'shape', ayah: first[0]?.number });
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [look]);

  // Whether the recording's own word times are published for every one of these Ayahs: known before
  // the video is made, and said, since an estimate is not the same thing. null: not known yet.
  const [published, setPublished] = useState<boolean | null>(null);
  const spoken = byWord && content && recitation ? `${file}|${recitation.code}` : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `spoken` names the Ayahs and the recording.
  useEffect(() => {
    setPublished(null);
    const [first, last] = [content?.ayahs[0]?.number, content?.ayahs.at(-1)?.number];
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
    const [first, last] = [content?.ayahs[0]?.number, content?.ayahs.at(-1)?.number];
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
    if (!content || !recitation || !support) return;
    const controller = new AbortController();
    abort.current = controller;
    setProblem(null);
    setMade(null);
    setMaking({ step: 'sound', done: 0 });
    const { AyahTooLongError, makeVideo, TooLongError } = await import('@/lib/share/video');
    try {
      const blob = await makeVideo({
        getSound,
        bed,
        reciter,
        content,
        shape,
        theme,
        byWord,
        wave,
        mark,
        frame,
        support,
        signal: controller.signal,
        onProgress: (step, done) => {
          if (!controller.signal.aborted) setMaking({ step, done });
        },
      });
      if (controller.signal.aborted) return;
      setMade(blob);
      onNote(t('videoReady'));
    } catch (error) {
      if (controller.signal.aborted) return;
      setProblem(
        error instanceof TooLongError
          ? { kind: 'long' }
          : error instanceof AyahTooLongError
            ? { kind: 'shape', ayah: error.ayah }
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
  return (
    <>
      <Stage busy={making !== null}>
        {made ? (
          // biome-ignore lint/a11y/useMediaCaption: the Ayahs are in the picture as they are recited.
          <video
            data-share-video
            src={made.url}
            controls
            playsInline
            aria-label={t('videoAlt', { title, reciter })}
            className={cx(stageMedia, 'rounded-sheet')}
          />
        ) : poster ? (
          // biome-ignore lint/performance/noImgElement: a picture just made here, from a blob.
          <img
            src={poster.url}
            alt={t('photoAlt', { title })}
            className={cx(stageMedia, 'rounded-sheet', making && 'opacity-60')}
          />
        ) : (
          <p className="text-sm text-ink-muted">{problem ? '' : t('drawing')}</p>
        )}
      </Stage>
      {recitation && (
        <p className="mt-3 flex items-center gap-2.5 text-sm">
          <ReciterAvatar code={recitation.reciter.code} name={reciter} size="sm" />
          <span>
            <span className="font-semibold">{reciter}</span>
            <span className="block text-ink-muted">
              {other ? t('otherReciter', { reciter: chosen.reciter[locale] }) : t('reciterNote')}
            </span>
          </span>
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-3">
        <SegmentedControl<Exclude<CardShape, 'wide'>>
          legend={t('shape')}
          name={`${id}-shape`}
          showLegend
          value={shape}
          onChange={setShape}
          options={[
            { value: 'square', label: t('shapes.square') },
            { value: 'story', label: t('shapes.story') },
          ]}
        />
        <ThemeControl name={`${id}-theme`} value={theme} onChange={setTheme} />
        <Switch checked={byWord} onChange={setByWord} className="min-h-10">
          {t('byWord')}
        </Switch>
        <Switch checked={wave} onChange={setWave} className="min-h-10">
          {t('wave')}
        </Switch>
        <Switch checked={frame} onChange={onFrame} className="min-h-10">
          {t('frame')}
        </Switch>
        <Switch checked={mark} onChange={setMark} className="min-h-10">
          {t('mark')}
        </Switch>
      </div>
      <SoundBed
        beds={beds}
        onChange={setBeds}
        getSound={getSound}
        onNote={onNote}
        busy={making !== null}
      />
      <div className="mt-3 space-y-1 text-sm text-ink-muted">
        {byWord && published !== null && (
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
            disabled={!content || !recitation || !support || problem?.kind === 'shape'}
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
