import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { formatNumber } from '@/lib/format';
import type { Following } from '@/lib/reciter-follow';
import type { ReciterSummary } from '@/lib/reciter-library';

/**
 * A reciter's monogram (design system §5): the first letter of the name shown beside it (the
 * interface language's), on `--paper-sunken`, in place of a photo until the owner provides one.
 */
export function ReciterMonogram({
  name,
  size = 'md',
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const letter = Array.from(name.trim())[0] ?? '';
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-paper-sunken leading-none text-accent',
        /[\u0600-\u06ff]/.test(letter) ? 'pb-1 font-quran' : 'font-semibold',
        size === 'lg' ? 'size-16 text-2xl' : size === 'sm' ? 'size-9 text-lg' : 'size-11 text-xl',
      )}
    >
      {letter}
    </span>
  );
}

/** The following label's message key (Reciters.following.*). */
export const followingKey = (following: Following) => `following.${following}` as const;

/**
 * One reciter in the library: the person, by name in the interface language only. Their
 * recordings (styles, how each is followed) are on their page; the row only says how many there
 * are, and how many Surahs when not all 114.
 */
export function ReciterRow({ reciter }: { reciter: ReciterSummary }) {
  const t = useTranslations('Reciters');
  const locale = useLocale() as Locale;
  const facts = [
    reciter.recordings > 1 &&
      t('recordingCount', {
        count: reciter.recordings,
        formatted: formatNumber(reciter.recordings, locale),
      }),
    reciter.surahCount < 114 &&
      t('surahCount', {
        count: reciter.surahCount,
        formatted: formatNumber(reciter.surahCount, locale),
      }),
  ].filter(Boolean);
  return (
    <li>
      <Link
        href={`/reciters/${reciter.code}`}
        className="flex items-center gap-4 border-b border-rule px-2 py-3 transition-colors duration-150 hover:bg-paper-sunken"
      >
        <ReciterMonogram name={locale === 'ar' ? reciter.ar : reciter.en} />
        <span className="min-w-0 flex-1 truncate font-semibold">
          {locale === 'ar' ? reciter.ar : <bdi lang="en">{reciter.en}</bdi>}
        </span>
        {facts.length > 0 && (
          <span className="shrink-0 text-end text-sm text-ink-muted">{facts.join(' · ')}</span>
        )}
      </Link>
    </li>
  );
}
