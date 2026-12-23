/** One filter of a section's search: its name, "any", and the choices. */
export function FilterSelect<T extends string>({
  label,
  any,
  value,
  onChange,
  options,
  quiet = false,
}: {
  label: string;
  any: string;
  value: T | null;
  onChange: (value: T | null) => void;
  options: { value: T; label: string }[];
  /** Its name for screen readers alone, where "any" says it. */
  quiet?: boolean;
}) {
  return (
    <label className="block min-w-0 text-sm text-ink-muted">
      <span className={quiet ? 'sr-only' : undefined}>{label}</span>
      <select
        value={value ?? ''}
        onChange={(event) =>
          onChange(options.find((option) => option.value === event.target.value)?.value ?? null)
        }
        className={`${quiet ? '' : 'mt-1 '}h-10 w-full min-w-0 rounded-control border border-rule bg-paper-raised px-2 text-sm text-ink pointer-coarse:h-11`}
      >
        <option value="">{any}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
