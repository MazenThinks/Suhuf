'use client';

import { ListOrdered } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cx } from '@/lib/cx';
import { type Panel, togglePanel, useWorkspace } from '@/stores/workspace';

/**
 * The trigger for the Surahs panel, in the reader's toolbar, at the panel's own (start) edge, below
 * 900px (from there the Surahs float along the window's edge with a handle of their own:
 * QuranWorkspace's SurahsDock; the owner's thirteenth pass): it opens the drawer. It says what it
 * opens: the panel's name beside its icon from 640px, under it on phones (from 388px; below that
 * the name is for screen readers only), and a numbered list, as in the phone's section bar.
 */
export function PanelToggle({ panel, className }: { panel: Panel; className?: string }) {
  const t = useTranslations('Workspace');
  const open = useWorkspace((s) => s.drawer === panel);
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-haspopup="dialog"
      onClick={() => togglePanel(panel)}
      className={cx(
        'inline-flex min-h-10 shrink-0 flex-col items-center justify-center gap-0.5 rounded-control px-1.5 text-xs font-semibold text-ink-muted transition-colors duration-150',
        'hover:bg-paper-sunken hover:text-ink aria-expanded:text-accent',
        'sm:flex-row sm:gap-1.5 sm:px-3 sm:text-sm',
        className,
      )}
    >
      <ListOrdered aria-hidden="true" strokeWidth={1.5} className="size-5 shrink-0" />
      <span className="max-[24.25rem]:sr-only">{t('surahsTitle')}</span>
    </button>
  );
}
