'use client';

import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import type { Locale } from '@/i18n/routing';
import { useCatalog } from '@/lib/use-catalog';
import { usePreferences } from '@/stores/preferences';

// Loaded when the reader asks to change the reciter.
const ReciterPicker = dynamic(
  () => import('@/components/reciters/reciter-picker').then((m) => m.ReciterPicker),
  { ssr: false },
);

/**
 * The Surah index's line: who recites the Surahs opened from it, and "Change", which shows the
 * reciter picker under it (every Sheikh, with a search, and their recordings).
 */
export function IndexReciter() {
  const t = useTranslations('Reader');
  const tWorkspace = useTranslations('Workspace');
  const locale = useLocale() as Locale;
  const id = useId();
  const catalog = useCatalog();
  const hydrated = usePreferences((s) => s.hydrated);
  const saved = usePreferences((s) => s.recitation);
  const [open, setOpen] = useState(false);
  const recitation = catalog && hydrated ? catalog.recitationFor(saved, null) : null;
  // Until the catalog has arrived there is no name yet: an empty line, not an empty button.
  if (!recitation) return <p className="text-sm">{'\u00a0'}</p>;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((shown) => !shown)}
        className="touch-area min-w-0 rounded-control text-start text-sm text-ink-muted hover:text-ink"
      >
        {t('recitedBy', { reciter: recitation.reciter[locale] })} <span aria-hidden="true">·</span>{' '}
        <span className="text-accent underline underline-offset-4">{tWorkspace('change')}</span>
      </button>
      {open && (
        <div id={id} className="mt-3 max-w-md rounded-sheet border border-rule bg-paper-raised p-4">
          <ReciterPicker surah={null} />
        </div>
      )}
    </div>
  );
}
