'use client';

import { useLocale } from 'next-intl';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { formatNumber } from '@/lib/format';

export type Choice<T extends string> = { value: T; label: ReactNode; count?: number };

/**
 * One choice of a few, in one press (design system §5): what a section shows, or a page's tabs. On a
 * phone a single row that slides sideways under the finger; where there is room, pills that wrap.
 * In a column beside what they narrow (`side`), from 900px: small pills, or a list (`rows`). Real
 * radio buttons, so the arrow keys move between them.
 */
export function Choices<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  side,
  opened = false,
}: {
  legend: ReactNode;
  name?: string;
  options: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  side?: 'pills' | 'rows';
  /** The one chosen has choices of its own under it: a list on a wide screen folds the others. */
  opened?: boolean;
}) {
  const locale = useLocale() as Locale;
  const own = useId();
  const row = useRef<HTMLDivElement>(null);
  // The one chosen is in sight in the row, wherever it was chosen (a link, "back").
  // biome-ignore lint/correctness/useExhaustiveDependencies: looks again when the choice changes.
  useEffect(() => {
    const area = row.current?.getBoundingClientRect();
    const chosen = row.current?.querySelector('label:has(:checked)')?.getBoundingClientRect();
    if (!area || !chosen || (chosen.left >= area.left && chosen.right <= area.right)) return;
    row.current?.scrollBy({ left: (chosen.left + chosen.right - area.left - area.right) / 2 });
  }, [value]);
  return (
    <fieldset className="min-w-0">
      <legend
        className={side ? 'text-sm font-semibold text-ink-muted max-md:sr-only md:mb-2' : 'sr-only'}
      >
        {legend}
      </legend>
      <div
        ref={row}
        data-slides-sideways
        className={cx(
          'quiet-scroller -mx-4 flex gap-2 overflow-x-auto overscroll-x-contain px-4 py-1 sm:-mx-6 sm:px-6 md:mx-0 md:overflow-visible md:p-0',
          side === 'rows' ? 'md:flex-col md:gap-0.5' : 'md:flex-wrap',
          side === 'pills' && 'md:gap-1.5',
        )}
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={cx(
              'relative inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-rule bg-paper-raised px-3.5 text-sm text-ink-muted transition-colors duration-150 hover:border-accent hover:text-ink has-checked:border-accent has-checked:bg-accent-soft has-checked:font-semibold has-checked:text-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent pointer-coarse:min-h-11',
              side === 'rows' &&
                'md:shrink md:justify-between md:rounded-control md:border-transparent md:bg-transparent md:px-2.5 md:py-1.5 md:hover:border-transparent md:hover:bg-paper-sunken',
              side === 'pills' && 'md:min-h-8 md:px-2.5 md:pointer-coarse:min-h-11',
              opened && option !== options[0] && option.value !== value && 'md:hidden',
            )}
          >
            <input
              type="radio"
              name={name ?? own}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            <span>{option.label}</span>
            {option.count !== undefined && (
              <span className="font-normal text-ink-muted">
                {formatNumber(option.count, locale)}
              </span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
