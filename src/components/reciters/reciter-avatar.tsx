import { cx } from '@/lib/cx';
import { reciterPhoto } from '@/lib/reciter-photos';

const monogramSizes = {
  xs: 'size-6 text-sm',
  sm: 'size-9 text-lg',
  md: 'size-11 text-xl',
  lg: 'size-16 text-2xl',
  xl: 'size-24 text-4xl',
} as const;

/**
 * A reciter's monogram (design system §5): the first letter of the name shown beside it (the
 * interface language's), on `--paper-sunken`, for a reciter without a photo (ReciterAvatar).
 */
export function ReciterMonogram({
  name,
  size = 'md',
}: {
  name: string;
  size?: keyof typeof monogramSizes;
}) {
  const letter = Array.from(name.trim())[0] ?? '';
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

const avatarSizes = {
  xs: 'size-6',
  sm: 'size-9',
  md: 'size-11',
  lg: 'size-16',
  xl: 'size-24',
} as const;

/**
 * A reciter's photo, round, where there is a freely licensed one (lib/reciter-photos.ts; the
 * owner's seventeenth pass), else their monogram. Beside their name, so it is decorative (no
 * text alternative); the photo's credit is on the About page. Inside a control named by its text
 * (the reciter picker), a monogram's letter would be text outside that name: there a reciter
 * without a photo has an empty space of the same size (`space`, keeping a list's names in line),
 * or nothing (`none`).
 */
export function ReciterAvatar({
  code,
  name,
  size = 'md',
  fallback = 'monogram',
}: {
  code: string;
  name: string;
  size?: keyof typeof avatarSizes;
  fallback?: 'monogram' | 'space' | 'none';
}) {
  const photo = reciterPhoto(code);
  if (!photo) {
    if (fallback === 'none') return null;
    if (fallback === 'space') return <span className={cx('shrink-0', avatarSizes[size])} />;
    return <ReciterMonogram name={name} size={size} />;
  }
  const large = size === 'lg' || size === 'xl';
  return (
    // biome-ignore lint/performance/noImgElement: a static export, served as is (next.config.ts)
    <img
      src={large ? photo.large : photo.small}
      alt=""
      width={large ? 640 : 160}
      height={large ? 640 : 160}
      loading="lazy"
      decoding="async"
      data-reciter-photo={code}
      className={cx(
        'shrink-0 rounded-full bg-paper-sunken object-cover ring-1 ring-rule',
        avatarSizes[size],
      )}
    />
  );
}
