import { Search } from 'lucide-react';
import { type Ref, useId } from 'react';

/** A section's own search field (Hadith, Dawah): large, with its label and hint for screen readers. */
export function SearchField({
  ref,
  label,
  placeholder,
  hint,
  value,
  onChange,
  onFocus,
  wide = false,
}: {
  ref?: Ref<HTMLInputElement>;
  label: string;
  placeholder: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
  onFocus?: () => void;
  /** As wide as its place; otherwise as the reading column. */
  wide?: boolean;
}) {
  const id = useId();
  return (
    <div className={wide ? 'relative' : 'relative max-w-reading'}>
      <label htmlFor={`${id}-q`} className="sr-only">
        {label}
      </label>
      <Search
        aria-hidden="true"
        strokeWidth={1.5}
        className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted"
      />
      <input
        ref={ref}
        id={`${id}-q`}
        type="search"
        value={value}
        onFocus={onFocus}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-describedby={`${id}-hint`}
        autoComplete="off"
        spellCheck={false}
        // The direction of what is typed; the placeholder keeps the page's.
        dir={value ? 'auto' : undefined}
        className="h-12 w-full rounded-sheet border border-rule bg-paper-raised ps-11 pe-3 text-ink placeholder:text-ink-muted"
      />
      <p id={`${id}-hint`} className="sr-only">
        {hint}
      </p>
    </div>
  );
}
