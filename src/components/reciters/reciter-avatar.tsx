import { Monogram } from '@/components/ui/monogram';
import { cx } from '@/lib/cx';
import { reciterPhoto } from '@/lib/reciter-photos';

const avatarSizes = {
  xs: 'size-6',
  sm: 'size-9',
  md: 'size-11',
  lg: 'size-16',
  xl: 'size-24',
} as const;

/**
 * A reciter's photo, round, where there is one (lib/reciter-photos.ts; the owner's seventeenth
 * pass), else their monogram. Beside their name, so it is decorative (no text alternative). Inside
 * a control named by its text (the reciter picker), a monogram's letter would be text outside that
 * name: there a reciter without a photo has an empty space of the same size (`space`, keeping a
 * list's names in line), or nothing (`none`).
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
    return <Monogram name={name} size={size} />;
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
