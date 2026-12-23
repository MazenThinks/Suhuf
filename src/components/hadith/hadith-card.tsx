'use client';

import { ChevronDown, ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SkeletonLines } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { useArabicChunk, useEnglishChunk } from '@/lib/hadith/load';
import { type HadithCard, hubHref, NO_FILTERS, readerHref } from '@/lib/hadith/model';
import { startAtTop } from '@/lib/start-at-top';
import { ArabicParts, linkClasses, SourceText } from './hadith-text';

/**
 * A long text is folded to ten lines (globals.css, .hadith-fold), and only where it takes four more:
 * fewer, and there would be little behind the button.
 */
const LONG = 14;
/**
 * The lines a text takes, near enough, until it is drawn and measured: letters to a line on a phone,
 * and on a wide screen, where the English pages set the two languages side by side. Arabic marks take
 * no room.
 */
const LETTERS = { ar: { phone: 38, wide: 84, half: 42 }, en: { phone: 44, wide: 100, half: 48 } };
const linesIn = (text: string, letters: number) =>
  text
    .replace(/[\u064b-\u065f\u0670]/g, '')
    .split('\n')
    .reduce((sum, line) => sum + Math.ceil(line.trim().length / letters), 0);

/** Where the card folds its text: as reckoned at first, then as it is measured. */
function useFold({ ar, en }: HadithCard) {
  const ref = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<boolean | null>(null);
  const reckon = (at: 'phone' | 'wide' | 'half') =>
    Math.max(linesIn(ar.text, LETTERS.ar[at]), en ? linesIn(en.text, LETTERS.en[at]) : 0);
  const phone = reckon('phone');
  // One this short is never folded, however narrow the screen.
  const watched = phone > LONG / 2;
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !watched) return;
    const measure = () => {
      const texts = [...element.querySelectorAll<HTMLElement>('[data-hadith-text]')];
      setMeasured(
        texts.some(
          (text) =>
            (text.parentElement?.scrollHeight ?? 0) >=
            (LONG - 0.5) * Number.parseFloat(getComputedStyle(text).lineHeight),
        ),
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [watched]);
  return {
    ref,
    narrow: measured ?? phone >= LONG,
    wide: measured ?? reckon(en ? 'half' : 'wide') >= LONG,
  };
}

/** The explanation, the lessons and the meanings of words, loaded when they are first asked for. */
function Explained({ card }: { card: HadithCard }) {
  const t = useTranslations('Hadith');
  const locale = useLocale() as Locale;
  const translated = locale === 'en' && card.en !== null;
  const arabic = useArabicChunk(translated ? null : card.chunk);
  const english = useEnglishChunk(translated ? card.chunk : null);
  const file = translated ? english : arabic;
  if (file.failed) {
    return (
      <Notice
        kind="error"
        action={
          <Button size="sm" onClick={file.retry}>
            {t('retry')}
          </Button>
        }
      >
        {t('loadFailed')}
      </Notice>
    );
  }
  const own = english.data?.hadiths.find((h) => h.id === card.id);
  const hadith = arabic.data?.hadiths.find((h) => h.id === card.id);
  if (!own && !hadith) return <SkeletonLines label={t('loading')} />;
  return (
    <>
      {own && (
        <>
          <SourceText arabic={false}>{own.explanation}</SourceText>
          {own.benefits && (
            <>
              <h4 className="mt-6 font-semibold">{t('benefits')}</h4>
              <SourceText arabic={false} list className="mt-2">
                {own.benefits}
              </SourceText>
            </>
          )}
        </>
      )}
      {hadith && <ArabicParts hadith={hadith} heading="h4" />}
    </>
  );
}

/** Words of the source in the language they are in. */
function Words({ arabic, children }: { arabic: boolean; children: ReactNode }) {
  return arabic ? (
    <bdi lang="ar" dir="rtl">
      {children}
    </bdi>
  ) : (
    children
  );
}

/**
 * A Hadith to read where it stands (the owner's thirtieth pass): the source's title, its text whole
 * in Arabic and, on the English pages, in English beside it, who narrates it, its attribution and its
 * grading in the source's own words; the explanation opens under it, and everything else is a press
 * away. A long text is folded by the page's style alone: all of it is there.
 */
export function Card({ card, onOpen }: { card: HadithCard; onOpen: () => void }) {
  const t = useTranslations('Hadith');
  const locale = useLocale() as Locale;
  const id = useId();
  const [whole, setWhole] = useState(false);
  const [explained, setExplained] = useState(false);
  const { ar, en } = card;
  const own = en ?? ar;
  const arabic = own === ar;
  const { ref, narrow, wide } = useFold(card);
  const fold = !whole && cx(narrow && 'hadith-fold', wide && 'hadith-fold-wide');
  const separator = locale === 'ar' ? '، ' : ', ';

  return (
    <article
      id={`hadith-${card.id}`}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-20 rounded-sheet border border-rule bg-paper-raised px-4 pt-5 pb-3 sm:px-7 sm:pt-6"
    >
      <h3
        id={`${id}-title`}
        lang={arabic ? 'ar' : 'en'}
        dir={arabic ? 'rtl' : 'ltr'}
        className={cx(
          'text-accent',
          // Two lines of it: the text under it is whole, and so is the title on the Hadith's own page.
          'line-clamp-2',
          arabic ? 'font-hadith text-lg leading-[1.8]' : 'text-sm font-semibold leading-relaxed',
        )}
      >
        <Link
          href={readerHref(card.id)}
          prefetch={false}
          onClick={onOpen}
          className="hover:underline hover:underline-offset-4"
        >
          {own.title}
        </Link>
      </h3>

      <div
        ref={ref}
        id={`${id}-text`}
        className={cx('mt-3', en && 'gap-x-10 lg:grid lg:grid-cols-2')}
      >
        <div className={cx(fold, en && 'lg:order-2')}>
          <SourceText arabic size="text-hadith-card">
            {ar.text}
          </SourceText>
        </div>
        {en && (
          <div className={cx('max-lg:mt-4', fold)}>
            <SourceText arabic={false}>{en.text}</SourceText>
          </div>
        )}
      </div>
      {(narrow || wide) && (
        <button
          type="button"
          aria-expanded={whole}
          aria-controls={`${id}-text`}
          onClick={() => setWhole(!whole)}
          className={cx(
            'mt-1 inline-flex min-h-9 items-center rounded-control text-sm font-semibold text-accent hover:underline hover:underline-offset-4 pointer-coarse:min-h-11',
            !wide && 'lg:hidden',
            !narrow && 'max-lg:hidden',
          )}
        >
          {t(whole ? 'showLess' : 'showWhole')}
        </button>
      )}

      <p className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-ink-muted pointer-coarse:gap-y-3">
        {card.narrators.length > 0 && (
          <>
            <span className="sr-only">{t('narrator')}: </span>
            <span>
              {card.narrators.map((narrator, i) => (
                <span key={narrator.key}>
                  {i > 0 && separator}
                  <Link
                    href={hubHref('', { ...NO_FILTERS, narrator: narrator.key })}
                    {...startAtTop}
                    prefetch={false}
                    className="touch-area inline-block underline decoration-rule underline-offset-4 hover:text-ink hover:decoration-ink"
                  >
                    <Words arabic={narrator.arabicOnly}>{narrator.label}</Words>
                  </Link>
                </span>
              ))}
            </span>
            <span aria-hidden="true">·</span>
          </>
        )}
        <span>
          <span className="sr-only">{t('source')}: </span>
          <Words arabic={arabic}>{own.attribution}</Words>
        </span>
        <span aria-hidden="true">·</span>
        <span className="font-semibold text-ink">
          <span className="sr-only">{t('grade')}: </span>
          <Words arabic={arabic}>{own.grade}</Words>
        </span>
        {locale === 'en' && !en && <span className="text-gilt">{t('arabicOnly')}</span>}
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 border-t border-rule pt-2">
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={explained}
          aria-controls={`${id}-explained`}
          onClick={() => setExplained(!explained)}
          className="-ms-3"
        >
          <ChevronDown
            aria-hidden="true"
            strokeWidth={1.5}
            className={cx(
              'size-4 transition-transform duration-150 motion-reduce:transition-none',
              explained && 'rotate-180',
            )}
          />
          {t(arabic && locale === 'en' ? 'explanationArabic' : 'explanation')}
        </Button>
        <Link
          href={readerHref(card.id)}
          prefetch={false}
          onClick={onOpen}
          className="inline-flex min-h-8 items-center gap-1 rounded-control text-sm font-semibold text-accent hover:underline hover:underline-offset-4 pointer-coarse:min-h-11"
        >
          {t('details')}
          <ChevronRight aria-hidden="true" strokeWidth={1.5} className="size-4 rtl:-scale-x-100" />
        </Link>
      </div>
      <section
        id={`${id}-explained`}
        hidden={!explained}
        aria-label={t('explanation')}
        className="border-t border-rule pt-5 pb-3"
      >
        {explained && (
          <>
            <Explained card={card} />
            <p className="mt-5 text-sm">
              <Link
                href={readerHref(card.id)}
                prefetch={false}
                onClick={onOpen}
                className={cx('touch-area inline-block', linkClasses)}
              >
                {t('detailsMore')}
              </Link>
            </p>
          </>
        )}
      </section>
    </article>
  );
}
