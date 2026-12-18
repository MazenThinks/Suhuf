'use client';

import { AudioLines, ListOrdered, Maximize2, Minimize2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { IconButton } from '@/components/ui/button';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { useCatalog } from '@/lib/use-catalog';
import { usePreferences } from '@/stores/preferences';
import {
  type Panel,
  panelIds,
  setFocusReading,
  showPanel,
  togglePanel,
  usePanelShown,
  useWide,
  useWorkspace,
} from '@/stores/workspace';

/**
 * The trigger for a workspace panel, in the reader's toolbar, at the panel's own edge: on wide
 * screens it shows or collapses the column, below them it opens the drawer. It says what it opens:
 * the panel's name beside its icon from 640px, under it on phones (from 388px; below that the name
 * is for screen readers only), and an icon of what is inside (a numbered list for the Surahs, the
 * sound of a recitation for the Reciters, as in the phone's section bar).
 */
export function PanelToggle({ panel, className }: { panel: Panel; className?: string }) {
  const t = useTranslations('Workspace');
  const wide = useWide();
  const shown = usePanelShown(panel);
  const drawer = useWorkspace((s) => s.drawer);
  const Icon = panel === 'surahs' ? ListOrdered : AudioLines;
  const expanded = wide ? shown : drawer === panel;
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={wide ? panelIds[panel] : undefined}
      aria-haspopup={wide ? undefined : 'dialog'}
      onClick={() => togglePanel(panel)}
      className={cx(
        'inline-flex min-h-10 shrink-0 flex-col items-center justify-center gap-0.5 rounded-control px-1.5 text-xs font-semibold text-ink-muted transition-colors duration-150',
        'hover:bg-paper-sunken hover:text-ink aria-expanded:text-accent',
        'sm:flex-row sm:gap-1.5 sm:px-3 sm:text-sm',
        className,
      )}
    >
      <Icon aria-hidden="true" strokeWidth={1.5} className="size-5 shrink-0" />
      <span className="max-[24.25rem]:sr-only">
        {panel === 'surahs' ? t('surahsTitle') : t('recitersTitle')}
      </span>
    </button>
  );
}

/** Wide screens only: collapses both columns for reading without distraction, or brings them back. */
export function FocusToggle() {
  const t = useTranslations('Workspace');
  const surahs = usePanelShown('surahs');
  const reciters = usePanelShown('reciters');
  const on = !surahs && !reciters;
  const Icon = on ? Minimize2 : Maximize2;
  return (
    <div className="hidden xl:block">
      <IconButton
        size="sm"
        label={t('focusReading')}
        aria-pressed={on}
        onClick={() => setFocusReading(!on)}
        icon={<Icon aria-hidden="true" strokeWidth={1.5} className="size-5" />}
      />
    </div>
  );
}

/** "Recited by …": opens the Reciters panel at its search, to change the reciter. */
export function ReciterChip({ name }: { name: string | null }) {
  const t = useTranslations('Reader');
  const tWorkspace = useTranslations('Workspace');
  // Until the catalog has arrived there is no name yet: an empty line, not an empty button.
  if (name === null) return <p className="text-sm">{'\u00a0'}</p>;
  return (
    <button
      type="button"
      onClick={() => showPanel('reciters', { focus: true })}
      className="min-w-0 rounded-control text-start text-sm text-ink-muted hover:text-ink"
    >
      {t('recitedBy', { reciter: name })} <span aria-hidden="true">·</span>{' '}
      <span className="text-accent underline underline-offset-4">{tWorkspace('change')}</span>
    </button>
  );
}

/** The Surah index's line: who recites the Surahs opened from it, and the way to change that. */
export function IndexReciterChip() {
  const locale = useLocale() as Locale;
  const catalog = useCatalog();
  const hydrated = usePreferences((s) => s.hydrated);
  const saved = usePreferences((s) => s.recitation);
  const recitation = catalog && hydrated ? catalog.recitationFor(saved, null) : null;
  return <ReciterChip name={recitation ? recitation.reciter[locale] : null} />;
}
