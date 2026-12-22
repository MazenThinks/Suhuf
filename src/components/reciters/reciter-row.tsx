import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { formatNumber } from '@/lib/format';
import type { Following } from '@/lib/reciter-follow';
import type { ReciterSummary } from '@/lib/reciter-library';
import { ReciterAvatar } from './reciter-avatar';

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
        <ReciterAvatar code={reciter.code} name={locale === 'ar' ? reciter.ar : reciter.en} />
        <span className="min-w-0 flex-1 font-semibold sm:truncate">
          {locale === 'ar' ? reciter.ar : <bdi lang="en">{reciter.en}</bdi>}
        </span>
        {facts.length > 0 && (
          <span className="shrink-0 text-end text-sm text-ink-muted">{facts.join(' · ')}</span>
        )}
      </Link>
    </li>
  );
}
