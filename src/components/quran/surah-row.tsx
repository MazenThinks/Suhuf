import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { cx } from '@/lib/cx';
import { formatNumber } from '@/lib/format';
import type { Surah } from '@/lib/quran';

/** The Surah number inside a small outlined marker, like an Ayah marker in a Mushaf. */
function SurahNumber({ value }: { value: string }) {
  return (
    <span className="relative inline-flex size-10 shrink-0 items-center justify-center text-xs font-semibold text-ink-muted">
      <svg
        aria-hidden="true"
        viewBox="0 0 40 40"
        fill="none"
        stroke="currentColor"
        className="absolute inset-0 size-full text-gilt"
      >
        <circle cx="20" cy="20" r="18.5" strokeWidth="1.25" />
        <circle cx="20" cy="20" r="15" strokeWidth="0.75" />
      </svg>
      <span className="relative">{value}</span>
    </span>
  );
}

const rowClasses =
  'grid grid-cols-[auto_1fr_auto] items-center gap-4 border-b border-rule px-2 py-3';

/** In the index's grid view (set on <html> before the first paint), the row becomes a tile. */
const tileClasses =
  'index-grid:h-full index-grid:gap-3 index-grid:rounded-sheet index-grid:border index-grid:bg-paper-raised index-grid:px-3';

const hoverClasses =
  'transition-colors duration-150 hover:bg-paper-sunken index-grid:hover:border-accent index-grid:hover:bg-paper-raised';

/**
 * One Surah in the index (design system §5). Names, type and counts come from
 * Tanzil's metadata (content/surahs.json). Without `href` it renders as a plain row.
 * With `layout="index"` it follows the index's list or grid view.
 */
export function SurahRow({
  surah,
  href,
  layout = 'row',
}: {
  surah: Pick<
    Surah,
    'number' | 'name' | 'transliteration' | 'meaning' | 'type' | 'ayahCount' | 'juz'
  >;
  href?: string;
  layout?: 'row' | 'index';
}) {
  const classes = cx(rowClasses, layout === 'index' && tileClasses);
  const t = useTranslations('Surah');
  const locale = useLocale();
  const [firstJuz, lastJuz] = surah.juz;
  const content = (
    <>
      <SurahNumber value={formatNumber(surah.number, locale)} />
      {/* The name in the interface language only (owner, 2026-12-15): the Arabic name in Arabic,
          the transliteration and meaning in English. */}
      {locale === 'ar' ? (
        <span className="min-w-0 font-surah text-2xl leading-normal">{surah.name}</span>
      ) : (
        <span className="min-w-0">
          <span className="block font-semibold">{surah.transliteration}</span>
          {/* Whole on a phone, over two lines where it must be. */}
          <span className="block text-sm text-ink-muted sm:truncate">{surah.meaning}</span>
        </span>
      )}
      <span className="text-end text-sm text-ink-muted">
        <span className="block whitespace-nowrap">
          {t(surah.type === 'Meccan' ? 'meccan' : 'medinan')} ·{' '}
          {t('ayahCount', {
            count: surah.ayahCount,
            formatted: formatNumber(surah.ayahCount, locale),
          })}
        </span>
        <span className="block whitespace-nowrap">
          {firstJuz === lastJuz
            ? t('juz', { number: formatNumber(firstJuz, locale) })
            : t('juzRange', {
                first: formatNumber(firstJuz, locale),
                last: formatNumber(lastJuz, locale),
              })}
        </span>
      </span>
    </>
  );

  return (
    <li>
      {href ? (
        <Link href={href} className={cx(classes, hoverClasses)}>
          {content}
        </Link>
      ) : (
        <div className={classes}>{content}</div>
      )}
    </li>
  );
}
