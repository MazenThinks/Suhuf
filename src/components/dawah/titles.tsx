import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import {
  kindOf,
  listHref,
  type ScholarName,
  scholarHref,
  type Titled,
  type VideoEntry,
} from '@/lib/dawah/model';
import { startAtTop } from '@/lib/start-at-top';

/**
 * A title from a channel, as the channel wrote it. In English, the owner's own English title where
 * there is one; otherwise the original, marked as Arabic (nothing here is translated).
 */
export function TitleText({ title }: { title: Titled }) {
  const locale = useLocale();
  if (locale !== 'ar' && title.en) return title.en;
  // Some channels name a video in Latin letters: its own direction, whatever the page's.
  return (
    <bdi lang={/[\u0600-\u06ff]/.test(title.ar) ? 'ar' : undefined} dir="auto">
      {title.ar}
    </bdi>
  );
}

/** The same as plain text: for a label or the window's title. */
export const plainTitle = (title: Titled, locale: string) =>
  locale === 'ar' ? title.ar : (title.en ?? title.ar);

/**
 * What a video is and what it is part of, in one line: "Book explanation · ...", "Podcast · ...",
 * "Short". Nothing for a video that stands alone.
 */
export function PartOf({
  video,
  link = false,
  className,
}: {
  video: VideoEntry;
  /** To the playlist or the show; not inside a row that is a link itself. */
  link?: boolean;
  className?: string;
}) {
  const t = useTranslations('Dawah');
  const { list } = video;
  const kind = kindOf(video) ?? list?.kind;
  if (!kind) return null;
  return (
    <span className={`block text-sm text-ink-muted wrap-break-word ${className ?? ''}`}>
      <span className="font-semibold text-accent">{t(`kinds.${kind}`)}</span>
      {list && (
        <>
          <span aria-hidden="true"> · </span>
          <span className="sr-only">: </span>
          {link ? (
            <Link
              href={listHref(list.id)}
              {...startAtTop}
              prefetch={false}
              className="touch-area underline decoration-rule decoration-2 underline-offset-4 hover:text-accent hover:decoration-accent"
            >
              <TitleText title={list.title} />
            </Link>
          ) : (
            <TitleText title={list.title} />
          )}
        </>
      )}
    </span>
  );
}

const nameOf = (scholar: ScholarName, locale: string) =>
  locale === 'ar' ? scholar.name.ar : scholar.name.en;

/** The names of a video's or a list's scholars, in the interface's language. */
export function ScholarNames({
  ids,
  scholars,
  links = false,
}: {
  ids: readonly string[];
  scholars: readonly ScholarName[];
  /** Each to their page, `quiet` without the look of a link; not inside a row that is one itself. */
  links?: boolean | 'quiet';
}) {
  const locale = useLocale();
  const named = scholars.filter((s) => ids.includes(s.id));
  return named.map((scholar, i) => (
    <span key={scholar.id}>
      {i > 0 && (locale === 'ar' ? '، ' : ', ')}
      {links ? (
        <Link
          href={scholarHref(scholar.id)}
          className={
            links === 'quiet'
              ? 'touch-area inline-block hover:text-accent'
              : 'touch-area inline-block text-accent underline underline-offset-4'
          }
        >
          {nameOf(scholar, locale)}
        </Link>
      ) : (
        nameOf(scholar, locale)
      )}
    </span>
  ));
}
