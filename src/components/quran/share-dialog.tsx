'use client';

import { Copy, Film, Image as ImageIcon, Link2, Share2, Type, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { NextIntlClientProvider, useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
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
import type { CardContent, CardShape } from '@/lib/share/card';
import type { CardTheme } from '@/lib/share/palettes';
import { quoteAyahs } from '@/lib/share/text';
import { surahs } from '@/lib/surah-list';
import { getAppliedTheme } from '@/lib/theme';
import ar from '@/messages/share/ar.json';
import en from '@/messages/share/en.json';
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

/** What this dialog says: it comes with it, not with every page of the site. */
const words = { ar, en };

// Loaded when a video is asked for: its options, and what draws them.
const VideoPanel = dynamic(() => import('./share-video'), {
  ssr: false,
  loading: () => <Stage busy>{null}</Stage>,
});

type Kind = 'text' | 'photo' | 'video';

/**
 * Share some Ayahs of one Surah (the owner's twenty-first pass) as text, as a picture, or as a
 * short video with the reciter's voice. Everything is made here, in the browser: nothing is
 * uploaded, and what this browser can't make it says so. Loaded the first time it is opened.
 */
export default function ShareDialog(props: DialogProps) {
  const locale = useLocale() as Locale;
  return (
    <NextIntlClientProvider locale={locale} messages={{ Share: words[locale] }}>
      <Dialog {...props} />
    </NextIntlClientProvider>
  );
}

type DialogProps = { span: AyahSpan; onClose: () => void };

function Dialog({ span, onClose }: DialogProps) {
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
      className={cx(
        'm-auto max-h-[92dvh] rounded-sheet border border-rule bg-paper p-0 text-ink shadow-float backdrop:bg-ink/40',
        // A video's options stand beside its picture where there is room.
        kind === 'video'
          ? 'w-[min(44rem,calc(100vw-1.5rem))] md:w-[min(62rem,calc(100vw-3rem))]'
          : 'w-[min(44rem,calc(100vw-1.5rem))]',
      )}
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
            <VideoPanel {...shared} frame={frame} onFrame={setFrame} surah={name} />
          )}
        </div>
        <p
          role="status"
          // Its room is kept, so that a note moves nothing; not on a phone held sideways.
          className="min-h-9 border-t border-rule px-5 py-2 text-sm text-ink-muted empty:border-transparent [@media(height<30rem)]:empty:min-h-0 [@media(height<30rem)]:empty:py-0"
        >
          {note}
        </p>
      </div>
    </dialog>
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
