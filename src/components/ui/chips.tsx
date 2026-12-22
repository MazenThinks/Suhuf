import type { ReactNode } from 'react';

export type Chip<T extends string> = { value: T; label: string; count?: ReactNode };

/**
 * One choice out of a few, as pills that wrap (design system §5): what a section shows, or a page's
 * tabs. Real radio buttons, so the arrow keys move between them and only one is chosen.
 */
export function Chips<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: readonly Chip<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="relative inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-rule bg-paper-raised px-3.5 text-sm text-ink-muted transition-colors duration-150 hover:border-accent hover:text-ink has-checked:border-accent has-checked:bg-accent-soft has-checked:font-semibold has-checked:text-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent pointer-coarse:min-h-11"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.label}
            {option.count !== undefined && <span className="font-normal">{option.count}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
