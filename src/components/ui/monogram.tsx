import { cx } from '@/lib/cx';

const monogramSizes = {
  xs: 'size-6 text-sm',
  sm: 'size-9 text-lg',
  md: 'size-11 text-xl',
  lg: 'size-16 text-2xl',
  xl: 'size-24 text-4xl',
} as const;

/**
 * A person's monogram (design system §5): the first letter of the name shown beside it (the
 * interface language's), on `--paper-sunken`: a reciter without a photo (ReciterAvatar), a scholar.
 * A title before the name ("Dr.") isn't its letter.
 */
export function Monogram({
  name,
  size = 'md',
}: {
  name: string;
  size?: keyof typeof monogramSizes;
}) {
  const letter = Array.from(name.trim().replace(/^\p{L}{1,2}\.\s*/u, ''))[0] ?? '';
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-paper-sunken leading-none text-accent',
        /[\u0600-\u06ff]/.test(letter) ? 'pb-1 font-quran' : 'font-semibold',
        monogramSizes[size],
      )}
    >
      {letter}
    </span>
  );
}
