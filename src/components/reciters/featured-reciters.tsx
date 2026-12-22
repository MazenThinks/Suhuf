import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import type { ReciterSummary } from '@/lib/reciter-library';
import { ReciterAvatar } from './reciter-avatar';
import { followingKey } from './reciter-row';

/**
 * The owner's featured reciters (content/featured.json, design system §10): one row of tiles, in
 * the owner's order. Two columns on phones (one below 360px), four from 768px.
 */
export function FeaturedReciters({
  title,
  reciters,
  more,
}: {
  title: string;
  reciters: ReciterSummary[];
  /** A link to the whole library after the title (the home page has one). */
  more?: { href: string; label: string };
}) {
  const t = useTranslations('Reciters');
  const locale = useLocale() as Locale;
  if (reciters.length === 0) return null;
  return (
    <section aria-labelledby="featured-reciters" className="mt-10">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="featured-reciters" className="text-lg font-semibold">
          {title}
        </h2>
        {more && (
          <Link
            href={more.href}
            className="touch-area text-sm text-accent underline underline-offset-4"
          >
            {more.label}
          </Link>
        )}
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-3 min-[22.5rem]:grid-cols-2 md:grid-cols-4">
        {reciters.map((reciter) => (
          <li key={reciter.code}>
            <Link
              href={`/reciters/${reciter.code}`}
              className="flex h-full items-center gap-3 rounded-sheet border border-rule bg-paper-raised p-3 transition-colors duration-150 hover:border-accent"
            >
              <ReciterAvatar code={reciter.code} name={locale === 'ar' ? reciter.ar : reciter.en} />
              <span className="min-w-0">
                <span className="block font-semibold leading-snug wrap-break-word">
                  {locale === 'ar' ? reciter.ar : <bdi lang="en">{reciter.en}</bdi>}
                </span>
                <span className="sr-only">, {t(followingKey(reciter.following))}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
