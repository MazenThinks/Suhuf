'use client';

import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, Suspense, useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SkeletonLines } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { formatNumber } from '@/lib/format';
import { dorarSearchUrl, numberLinks, sourceUrl, sunnahSearchUrl } from '@/lib/hadith/links';
import { type Loaded, lastResults, useArabicChunk, useEnglishChunk } from '@/lib/hadith/load';
import {
  type ArabicHadith,
  chunkOf,
  type EnglishHadith,
  type HadithChunk,
  hubHref,
  NO_FILTERS,
  readerHref,
} from '@/lib/hadith/model';
import { startAtTop, useStartAtTop } from '@/lib/hadith/start-at-top';

const linkClasses = 'text-accent underline underline-offset-4';

/**
 * The source's text, exactly: a paragraph for each of its lines (or an entry, where the lines are a
 * list), with no character added, removed or changed. Arabic is always set in the reading Naskh,
 * never the interface's face, since it may quote the Quran.
 */
function SourceText({
  arabic,
  size = 'text-hadith',
  list = false,
  className,
  children,
}: {
  arabic: boolean;
  /** The Arabic's size: the Hadith itself is set larger than what explains it. */
  size?: 'text-hadith-matn' | 'text-hadith' | 'text-lg';
  list?: boolean;
  className?: string;
  children: string;
}) {
  const lines = children
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line, i) => ({ key: `${i}`, line }));
  const classes = cx(
    'break-words',
    arabic ? cx('font-hadith', size) : 'text-translation',
    className,
  );
  const language = { lang: arabic ? 'ar' : 'en', dir: arabic ? 'rtl' : 'ltr' };
  return list && lines.length > 1 ? (
    <ul {...language} data-hadith-text className={cx('list-disc space-y-2 ps-6', classes)}>
      {lines.map(({ key, line }) => (
        <li key={key} className="marker:text-[0.6em] marker:text-ink-faint">
          {line}
        </li>
      ))}
    </ul>
  ) : (
    <div {...language} data-hadith-text className={cx('space-y-3', classes)}>
      {lines.map(({ key, line }) => (
        <p key={key}>{line}</p>
      ))}
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-10">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Text of a Hadith's own that stays folded until asked for. */
function More({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group mt-10 border-y border-rule">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-control py-2 font-semibold [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          strokeWidth={1.5}
          className="size-5 shrink-0 text-ink-muted transition-transform duration-150 group-open:rotate-90 rtl:-scale-x-100"
        />
        {title}
      </summary>
      <div className="pb-6">{children}</div>
    </details>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] items-baseline gap-x-3 py-2.5 sm:grid-cols-[8rem_1fr] sm:gap-x-4">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/** Who narrates it, who reports it, its grading, numbers and topics: the source's words first. */
function Reference({ hadith, english }: { hadith: ArabicHadith; english: EnglishHadith | null }) {
  const t = useTranslations('Hadith');
  const locale = useLocale() as Locale;
  const own = locale === 'ar' ? null : english;
  const inArabic = (text: string) => (
    <bdi lang="ar" dir="rtl" className="font-hadith whitespace-pre-line text-lg">
      {text}
    </bdi>
  );
  return (
    <Part title={t('reference')}>
      <dl className="mt-3 divide-y divide-rule border-y border-rule">
        <Fact label={t('narrator')}>
          {hadith.narrators.length === 0
            ? t('narratorUnnamed')
            : hadith.narrators.map((narrator, i) => (
                <span key={narrator.key}>
                  {i > 0 && (locale === 'ar' ? '، ' : ', ')}
                  <Link
                    href={hubHref('', { ...NO_FILTERS, narrator: narrator.key })}
                    className={cx('touch-area inline-block', linkClasses)}
                  >
                    {locale === 'ar'
                      ? narrator.ar
                      : // The English text's own spelling; with several, each one's usual name.
                        (((hadith.narrators.length === 1 && own?.narrator) || narrator.en) ??
                        inArabic(narrator.ar))}
                  </Link>
                </span>
              ))}
        </Fact>
        <Fact label={t('source')}>
          <p>{own ? own.attribution : inArabic(hadith.attribution)}</p>
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm pointer-coarse:gap-y-5">
            {hadith.collections.map((collection) => (
              <Link
                key={collection}
                href={hubHref('', { ...NO_FILTERS, collection })}
                className={cx('touch-area inline-block', linkClasses)}
              >
                {t(`compilers.${collection}`)}
              </Link>
            ))}
          </p>
        </Fact>
        {hadith.numbers.length > 0 && (
          <Fact label={t('number')}>
            <ul>
              {hadith.numbers.map(({ collection, number }) => (
                <li key={collection}>
                  {/* A range (1258 - 1259) runs the way the line does. */}
                  {t(`books.${collection}`)}{' '}
                  <bdi dir={locale === 'ar' ? 'rtl' : 'ltr'}>{number}</bdi>
                </li>
              ))}
            </ul>
          </Fact>
        )}
        <Fact label={t('grade')}>
          {own && <p>{own.grade}</p>}
          <p>{inArabic(hadith.grade)}</p>
          <p className="mt-1 text-sm text-ink-muted">{t('gradeSource')}</p>
        </Fact>
        {hadith.topics.length > 0 && (
          <Fact label={t('topicsLabel')}>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 pointer-coarse:gap-y-5">
              {hadith.topics.map((topic) => (
                <li key={topic.id}>
                  <Link
                    href={hubHref('', { ...NO_FILTERS, topic: topic.id })}
                    className={cx('touch-area inline-block', linkClasses)}
                  >
                    {topic[locale] || (
                      <bdi lang="ar" dir="rtl">
                        {topic.ar}
                      </bdi>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </Fact>
        )}
      </dl>
    </Part>
  );
}

function Outside({ href, note, children }: { href: string; note: string; children: ReactNode }) {
  const t = useTranslations('Hadith');
  return (
    <li className="py-3">
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className={cx('touch-area inline-flex items-center gap-2 font-semibold', linkClasses)}
      >
        <span>{children}</span>
        <ExternalLink aria-hidden="true" strokeWidth={1.5} className="size-4 shrink-0" />
        <span className="sr-only">{t('newTab')}</span>
      </a>
      <p className="mt-1 text-sm text-ink-muted">{note}</p>
    </li>
  );
}

function Verify({ hadith }: { hadith: ArabicHadith }) {
  const t = useTranslations('Hadith');
  const locale = useLocale() as Locale;
  const site: Locale = locale === 'en' && !hadith.english ? 'ar' : locale;
  return (
    <Part title={t('verify')}>
      <p className="mt-2 text-ink-muted">{t('verifyIntro')}</p>
      <ul className="mt-4 divide-y divide-rule border-y border-rule">
        <Outside href={sourceUrl(hadith.id, site)} note={t('verifySourceNote')}>
          {t('verifySource')}
        </Outside>
        <Outside href={dorarSearchUrl(hadith.opening)} note={t('verifyDorarNote')}>
          {t('verifyDorar')}
        </Outside>
        {numberLinks(hadith).map((link) => (
          <Outside key={link.collection} href={link.url} note={t('verifyNumberNote')}>
            {t('verifyNumber', { book: t(`books.${link.collection}`), number: link.number })}
          </Outside>
        ))}
        <Outside href={sunnahSearchUrl(hadith.opening)} note={t('verifySunnahNote')}>
          {t('verifySunnah')}
        </Outside>
      </ul>
    </Part>
  );
}

/** Previous and next among the results it was opened from. */
function Steps({ id }: { id: string }) {
  const t = useTranslations('Hadith');
  const locale = useLocale() as Locale;
  const ids = lastResults()?.ids ?? [];
  const at = ids.indexOf(id);
  if (at < 0 || ids.length < 2) return null;
  const step = (to: string | undefined, label: string, icon: ReactNode, end: boolean) =>
    to === undefined ? (
      <span />
    ) : (
      <Link
        href={readerHref(to)}
        {...startAtTop}
        prefetch={false}
        rel={end ? 'next' : 'prev'}
        className="inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-sm font-semibold text-accent hover:bg-paper-raised"
      >
        {!end && icon}
        {label}
        {end && icon}
      </Link>
    );
  const icon = 'size-5 shrink-0 rtl:-scale-x-100';
  return (
    <nav
      aria-label={t('stepsLabel')}
      className="mt-10 grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-t border-rule pt-4"
    >
      {step(
        ids[at - 1],
        t('previous'),
        <ChevronLeft aria-hidden="true" strokeWidth={1.5} className={icon} />,
        false,
      )}
      <p className="text-sm text-ink-muted">
        {t('position', {
          number: formatNumber(at + 1, locale),
          total: formatNumber(ids.length, locale),
        })}
      </p>
      <div className="text-end">
        {step(
          ids[at + 1],
          t('next'),
          <ChevronRight aria-hidden="true" strokeWidth={1.5} className={icon} />,
          true,
        )}
      </div>
    </nav>
  );
}

function Article({
  hadith,
  english,
  stepped,
  versions,
}: {
  hadith: ArabicHadith;
  english: EnglishHadith | null;
  /** Reached from another Hadith: the focus moves to this one. */
  stepped: boolean;
  /** Of the source's files, in Arabic and in English (their terms ask for them to be shown). */
  versions: { ar: string; en: string | null };
}) {
  const t = useTranslations('Hadith');
  const locale = useLocale() as Locale;
  const own = locale === 'ar' ? null : english;
  const arabicOnly = locale !== 'ar' && !english;
  const title = own?.title ?? hadith.title;
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const before = document.title;
    document.title = t('documentTitle', { title });
    return () => {
      document.title = before;
    };
  }, [t, title]);
  useEffect(() => {
    if (stepped && hadith.id) headingRef.current?.focus({ preventScroll: true });
  }, [stepped, hadith.id]);

  const arabicParts = (
    <>
      <SourceText arabic className="mt-3">
        {hadith.explanation}
      </SourceText>
      {hadith.benefits && (
        <>
          <h3 className="mt-6 font-semibold">{t('benefits')}</h3>
          <SourceText arabic list className="mt-2">
            {hadith.benefits}
          </SourceText>
        </>
      )}
      {hadith.wordMeanings && (
        <>
          <h3 className="mt-6 font-semibold">{t('wordMeanings')}</h3>
          <SourceText arabic list className="mt-2">
            {hadith.wordMeanings}
          </SourceText>
        </>
      )}
    </>
  );
  const version = {
    ar: t('versionAr', { version: versions.ar }),
    en: versions.en && t('versionEn', { version: versions.en }),
  };

  return (
    <article>
      <h1
        ref={headingRef}
        tabIndex={-1}
        lang={own ? 'en' : 'ar'}
        dir={own ? 'ltr' : 'rtl'}
        className={cx(
          'scroll-mt-24 outline-none',
          own
            ? 'text-lg font-semibold sm:text-xl'
            : 'font-hadith text-2xl leading-[1.7] text-ink max-sm:text-xl max-sm:leading-[1.8]',
        )}
      >
        {title}
      </h1>

      {arabicOnly && (
        <div className="mt-6">
          <Notice kind="info">{t('noEnglish')}</Notice>
        </div>
      )}

      <section
        aria-label={t('textArabic')}
        className="mt-6 rounded-sheet border border-rule bg-paper-raised px-4 py-5 sm:px-6"
      >
        <SourceText arabic size="text-hadith-matn">
          {hadith.text}
        </SourceText>
      </section>
      {own && (
        <section aria-label={t('textEnglish')} className="mt-5 px-4 sm:px-6">
          <SourceText arabic={false}>{own.text}</SourceText>
        </section>
      )}

      <Reference hadith={hadith} english={english} />

      <Part title={arabicOnly ? t('explanationArabic') : t('explanation')}>
        {own ? (
          <SourceText arabic={false} className="mt-3">
            {own.explanation}
          </SourceText>
        ) : (
          arabicParts
        )}
      </Part>
      {own && (
        <Part title={t('benefits')}>
          {own.benefits ? (
            <SourceText arabic={false} list className="mt-3">
              {own.benefits}
            </SourceText>
          ) : (
            <p className="mt-3 text-ink-muted">{t('noBenefits')}</p>
          )}
        </Part>
      )}
      {own && <More title={t('arabicOriginal')}>{arabicParts}</More>}

      <Verify hadith={hadith} />

      {hadith.references && (
        <More title={t('references')}>
          <p className="text-sm text-ink-muted">{t('referencesNote')}</p>
          <SourceText arabic size="text-lg" className="mt-3">
            {hadith.references}
          </SourceText>
        </More>
      )}

      <p className="mt-8 text-sm text-ink-muted">
        {t.rich('credit', {
          link: (chunks) => (
            <a href="https://hadeethenc.com" className={cx('touch-area inline-block', linkClasses)}>
              {chunks}
            </a>
          ),
          versions: own && version.en ? t('and', { one: version.en, two: version.ar }) : version.ar,
        })}
      </p>
    </article>
  );
}

/** The Hadith asked for, or what stands in its place while it loads or if it can't be shown. */
function Body({
  hadith,
  arabic,
  english,
  stepped,
  missing,
  failed,
}: {
  hadith: ArabicHadith | null;
  arabic: HadithChunk<ArabicHadith> | null;
  /** The English texts; `false` on the Arabic pages, which don't need them. */
  english: HadithChunk<EnglishHadith> | null | false;
  stepped: boolean;
  missing: boolean;
  failed: Loaded<unknown>[];
}) {
  const t = useTranslations('Hadith');
  if (missing) return <Notice kind="empty">{t('notFound')}</Notice>;
  if (failed.length > 0) {
    return (
      <Notice
        kind="error"
        action={
          <Button
            size="sm"
            onClick={() => {
              for (const file of failed) file.retry();
            }}
          >
            {t('retry')}
          </Button>
        }
      >
        {t('loadFailed')}
      </Notice>
    );
  }
  if (!hadith || !arabic || english === null) return <SkeletonLines label={t('loading')} />;
  return (
    <Article
      hadith={hadith}
      english={(english || null)?.hadiths.find((h) => h.id === hadith.id) ?? null}
      stepped={stepped}
      versions={{ ar: arabic.source.version, en: english ? english.source.version : null }}
    />
  );
}

function Reader({ firstIds }: { firstIds: readonly number[] }) {
  const t = useTranslations('Hadith');
  const locale = useLocale() as Locale;
  const id = useSearchParams().get('id') ?? '';
  useStartAtTop(id);
  // Read once: the results stay the same while the reader steps through them.
  const [results] = useState(lastResults);
  // The first Hadith leaves the focus where the page did.
  const [opened] = useState(id);
  const from = results?.ids.includes(id) ? results.href : null;

  const chunk = chunkOf(id, firstIds);
  const arabic = useArabicChunk(chunk);
  const english = useEnglishChunk(locale === 'en' ? chunk : null);
  const hadith = arabic.data?.hadiths.find((h) => h.id === id) ?? null;
  const other = locale === 'ar' ? 'en' : 'ar';

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 text-sm">
        <Link
          href={from ?? '/hadith/'}
          className={cx('touch-area inline-flex items-center gap-1', linkClasses)}
        >
          <ChevronLeft
            aria-hidden="true"
            strokeWidth={1.5}
            className="size-4 shrink-0 rtl:-scale-x-100"
          />
          {from ? t('backToResults') : t('backToHub')}
        </Link>
        {hadith?.english && (
          <Link
            href={readerHref(id)}
            locale={other}
            hrefLang={other}
            className={cx('touch-area inline-block', linkClasses)}
          >
            {t('otherLanguage')}
          </Link>
        )}
      </div>
      <Body
        hadith={hadith}
        arabic={arabic.data}
        english={locale === 'en' && english.data}
        stepped={id !== opened}
        missing={chunk === null || (arabic.data !== null && !hadith)}
        failed={[arabic, english].filter((file) => file.failed)}
      />
      <Steps id={id} />
    </>
  );
}

/**
 * One Hadith (spec §4.12): its text, its reference card, its explanation, and where to verify it. One
 * page serves them all, by the id in its address (/hadith/read/?id=…): a page each, in both
 * languages, would be more files than the free hosting allows (architecture §5, Hadith).
 */
export function HadithReader({ firstIds }: { firstIds: readonly number[] }) {
  const t = useTranslations('Hadith');
  return (
    <Suspense fallback={<SkeletonLines label={t('loading')} />}>
      <Reader firstIds={firstIds} />
    </Suspense>
  );
}
