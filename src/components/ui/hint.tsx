'use client';

import { Lightbulb, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useId, useRef } from 'react';
import { IconButton } from '@/components/ui/button';
import { cx } from '@/lib/cx';
import { focusInPlace } from '@/lib/focus';
import type { HintId } from '@/lib/preferences';
import { usePreferences } from '@/stores/preferences';

/**
 * A short guide for a first-time reader (design system §5, "Hints"): one muted line or two with a
 * lightbulb, shown until dismissed (saved on this device), never in the way of the text. Shown only
 * once the saved preferences are read, so a reader who dismissed it never sees it flash. Dismissing
 * moves focus to `focusAfter` (an element id, or the first control inside it), or to the next
 * thing after the guide.
 */
export function Hint({
  id,
  children,
  focusAfter,
  className,
}: {
  id: HintId;
  children: ReactNode;
  focusAfter?: string;
  className?: string;
}) {
  const t = useTranslations('Hints');
  const labelId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const shown = usePreferences((s) => s.hydrated && !s.hints.includes(id));
  if (!shown) return null;

  const dismiss = () => {
    const target = focusAfter ? document.getElementById(focusAfter) : null;
    const after =
      (target?.matches(FOCUSABLE) ? target : target?.querySelector<HTMLElement>(FOCUSABLE)) ??
      nextFocusable(ref.current);
    const { hints, update } = usePreferences.getState();
    update({ hints: [...hints, id] });
    requestAnimationFrame(() => focusInPlace(after));
  };

  return (
    <div
      ref={ref}
      role="note"
      aria-labelledby={labelId}
      className={cx(
        'flex items-start gap-2 rounded-sheet border border-rule bg-paper-raised py-2 ps-3 pe-1 text-sm text-ink-muted motion-safe:animate-ayah-in',
        className,
      )}
    >
      <Lightbulb
        aria-hidden="true"
        strokeWidth={1.5}
        className="mt-0.5 size-4 shrink-0 text-accent"
      />
      <p className="min-w-0 flex-1 py-1">
        <span id={labelId} className="sr-only">
          {t('label')}
        </span>
        {children}
      </p>
      <IconButton
        size="sm"
        label={t('dismiss')}
        onClick={dismiss}
        icon={<X aria-hidden="true" strokeWidth={1.5} className="size-4" />}
      />
    </div>
  );
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The first element after `element` in the document that takes focus from the keyboard. */
function nextFocusable(element: HTMLElement | null): HTMLElement | null {
  if (!element) return null;
  const all = document.querySelectorAll<HTMLElement>(FOCUSABLE);
  for (const candidate of all) {
    if (
      !element.contains(candidate) &&
      element.compareDocumentPosition(candidate) & Node.DOCUMENT_POSITION_FOLLOWING &&
      candidate.offsetParent !== null
    ) {
      return candidate;
    }
  }
  return null;
}
