'use client';

import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';

export type SegmentedOption<T extends string> = { value: T; label: string; icon?: ReactNode };

/**
 * A small group of radio buttons drawn as one control (design system §5, like the Ayah display
 * switch): a fieldset with a legend, arrow keys move between options, the chosen one is raised.
 */
export function SegmentedControl<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  showLegend = false,
  iconsOnly = false,
  fill = false,
  columns,
}: {
  legend: string;
  name: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Show the legend as a small label above the control (otherwise for screen readers only). */
  showLegend?: boolean;
  /** Draw only the options' icons; their labels are for screen readers and tooltips. */
  iconsOnly?: boolean;
  /** Take the full width, in equal parts (in a narrow panel). */
  fill?: boolean;
  /** With `fill`: this many options to a row (more options than fit in one row). */
  columns?: 3;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className={showLegend ? 'mb-1 text-sm font-semibold' : 'sr-only'}>{legend}</legend>
      <div
        className={cx(
          'gap-1 rounded-sheet border border-rule bg-paper-sunken p-1',
          fill
            ? columns === 3
              ? 'grid grid-cols-3'
              : 'grid auto-cols-fr grid-flow-col'
            : 'inline-flex max-w-full flex-wrap',
        )}
      >
        {options.map((option) => (
          <label
            key={option.value}
            title={iconsOnly ? option.label : undefined}
            className={cx(
              // relative: the hidden radio sits inside its label (a touch screen reader finds it there).
              'relative flex cursor-pointer items-center gap-1.5 rounded-control py-1.5 text-sm text-ink-muted',
              fill ? 'justify-center px-1 text-center' : 'px-3',
              'transition-colors duration-150 hover:text-ink',
              'has-checked:bg-paper-raised has-checked:text-accent',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.icon}
            {iconsOnly ? <span className="sr-only">{option.label}</span> : option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
