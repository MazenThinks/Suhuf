'use client';

import { useTranslations } from 'next-intl';
import { cx } from '@/lib/cx';
import type { ArabicHadith } from '@/lib/hadith/model';

export const linkClasses = 'text-accent underline underline-offset-4';

/**
 * The source's text, exactly: a paragraph for each of its lines (or an entry, where the lines are a
 * list), with no character added, removed or changed. Arabic is always set in the reading Naskh,
 * never the interface's face, since it may quote the Quran.
 */
export function SourceText({
  arabic,
  size = 'text-hadith',
  list = false,
  className,
  children,
}: {
  arabic: boolean;
  /** The Arabic's size: the Hadith itself is set larger than what explains it. */
  size?: 'text-hadith-matn' | 'text-hadith-card' | 'text-hadith' | 'text-lg';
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

/** The explanation in Arabic, with the lessons and the meanings of words, as the source has them. */
export function ArabicParts({
  hadith,
  heading: Heading = 'h3',
}: {
  hadith: ArabicHadith;
  heading?: 'h3' | 'h4';
}) {
  const t = useTranslations('Hadith');
  return (
    <>
      <SourceText arabic className="mt-3">
        {hadith.explanation}
      </SourceText>
      {hadith.benefits && (
        <>
          <Heading className="mt-6 font-semibold">{t('benefits')}</Heading>
          <SourceText arabic list className="mt-2">
            {hadith.benefits}
          </SourceText>
        </>
      )}
      {hadith.wordMeanings && (
        <>
          <Heading className="mt-6 font-semibold">{t('wordMeanings')}</Heading>
          <SourceText arabic list className="mt-2">
            {hadith.wordMeanings}
          </SourceText>
        </>
      )}
    </>
  );
}
