import { Bookmark, BookmarkCheck, BookOpenText, Copy, Share2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { AyahText } from '@/components/quran/ayah-text';
import { IconButton } from '@/components/ui/button';
import { cx } from '@/lib/cx';
import { mushafNumber } from '@/lib/format';

export type AyahTranslation = { text: string; lang: string; dir: 'ltr' | 'rtl' };

/**
 * How the Ayah being recited is marked (globals.css, "The Ayah being recited"; the owner's
 * sixteenth pass): `block`, Ayah per line's soft card with a gilt line where the Arabic begins;
 * `inline`, Mushaf flow's stroke behind each line of the words; false, nothing (One Ayah, where
 * the Ayah is alone on screen). Nothing moves or resizes when it changes.
 */
export type Band = 'block' | 'inline' | false;

/**
 * One Ayah in the reader (design system §5). `text` is rendered exactly as given:
 * pass Tanzil's text unchanged. The end-of-Ayah sign and number follow it, as in a Mushaf.
 */
export function AyahBlock({
  number,
  text,
  translation,
  current = false,
  actions,
  id = `ayah-${number}`,
}: {
  number: number;
  text: string;
  translation?: AyahTranslation;
  current?: boolean;
  actions?: ReactNode;
  /** Anchor for links to this Ayah. Override only when a page shows more than one Surah. */
  id?: string;
}) {
  const t = useTranslations('Quran');
  return (
    <li
      id={id}
      aria-current={current ? 'true' : undefined}
      data-band="block"
      className="group relative scroll-mt-40 scroll-mb-24 px-4 py-4"
    >
      <span className="sr-only">{t('ayahNumber', { number })}</span>
      <p lang="ar" dir="rtl" className="quran-text">
        <AyahText text={text} />
        {/* A no-break space keeps the end-of-Ayah sign on the line of the Ayah's last word. */}
        {' '}
        <span aria-hidden="true" className="ayah-end whitespace-nowrap">
          {`۝${mushafNumber(number)}`}
        </span>
      </p>
      {translation && (
        <p
          lang={translation.lang}
          dir={translation.dir}
          className="mt-2 text-translation text-ink-muted"
        >
          {translation.text}
        </p>
      )}
      {actions && (
        // biome-ignore lint/a11y/useSemanticElements: a row of action buttons, not form fields; a fieldset would need a legend and form styling
        <div
          role="group"
          aria-label={t('actionsLabel')}
          className={cx(
            'mt-2 flex justify-end gap-1 transition-opacity duration-150',
            // Mouse and trackpad: a small floating toolbar on the Ayah's bottom edge, shown on
            // hover or focus. It takes no space, so the text never moves and Ayahs stay close.
            'pointer-fine:absolute pointer-fine:end-3 pointer-fine:bottom-0 pointer-fine:z-10 pointer-fine:mt-0 pointer-fine:translate-y-1/2',
            'pointer-fine:rounded-full pointer-fine:border pointer-fine:border-rule pointer-fine:bg-paper-raised pointer-fine:px-1 pointer-fine:shadow-float',
            'pointer-fine:pointer-events-none pointer-fine:opacity-0',
            'pointer-fine:group-hover:pointer-events-auto pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:pointer-events-auto pointer-fine:group-focus-within:opacity-100',
          )}
        >
          {actions}
        </div>
      )}
    </li>
  );
}

/**
 * The Bismillah shown as a heading. Pass the text split from this Surah's own Ayah 1
 * (`splitBismillah`), never a shared string.
 */
export function BismillahHeading({
  text,
  current = false,
  band = 'block',
  id,
}: {
  text: string;
  current?: boolean;
  /** How it is marked while recited: as the Ayahs around it are (Band). */
  band?: Band;
  id?: string;
}) {
  return (
    <div
      id={id}
      aria-current={current ? 'true' : undefined}
      data-band={band === 'block' ? 'block' : undefined}
      className="relative scroll-mt-40 scroll-mb-24 px-4 py-2"
    >
      <p lang="ar" dir="rtl" className="quran-text isolate text-center">
        {band === 'inline' ? (
          // The stroke behind its words, as Mushaf flow marks an Ayah's.
          <span data-band="inline">
            <span>{text}</span>
          </span>
        ) : (
          text
        )}
      </p>
    </div>
  );
}

const actionIcons = {
  bookmark: Bookmark,
  copy: Copy,
  share: Share2,
  tafsir: BookOpenText,
};

export type AyahAction = keyof typeof actionIcons;

/**
 * Icon buttons for an Ayah. Pointer devices see them on hover or focus; touch screens
 * see them always (design system §5). Pages pass only the actions that work.
 */
export function AyahActions({
  actions,
  onAction,
  bookmarked = false,
}: {
  actions: AyahAction[];
  /** Without it the buttons are inert: only the design review page leaves it out. */
  onAction?: (action: AyahAction) => void;
  /** The Ayah is saved in My Library: the bookmark button is a toggle, pressed. */
  bookmarked?: boolean;
}) {
  const t = useTranslations('Quran.actions');
  return actions.map((action) => {
    const toggle = action === 'bookmark';
    const Icon = toggle && bookmarked ? BookmarkCheck : actionIcons[action];
    return (
      <IconButton
        key={action}
        size="sm"
        label={t(action)}
        aria-pressed={toggle ? bookmarked : undefined}
        onClick={onAction && (() => onAction(action))}
        icon={<Icon aria-hidden="true" strokeWidth={1.5} className="size-5" />}
      />
    );
  });
}

/** Tanzil's terms: credit the source with a link to tanzil.net on every page that shows the text. */
export function QuranCredits({ translator }: { translator?: string }) {
  const t = useTranslations('Quran');
  return (
    <p className="text-sm text-ink-muted">
      {t.rich('textSource', {
        link: (chunks) => (
          <a href="https://tanzil.net/" className="text-accent underline underline-offset-4">
            {chunks}
          </a>
        ),
      })}
      {translator && (
        <>
          {' · '}
          {t('translation')} <bdi lang="en">{translator}</bdi>
        </>
      )}
    </p>
  );
}
