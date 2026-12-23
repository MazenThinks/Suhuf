import { Monogram } from '@/components/ui/monogram';
import { cx } from '@/lib/cx';
import { dawahPhoto } from '@/lib/dawah/photos';

const sizes = { xs: 'size-6', sm: 'size-9', md: 'size-11', lg: 'size-16' } as const;

/**
 * A scholar or a show, round: their photo where the owner has put one (lib/dawah/photos.ts), else
 * their monogram. Beside their name, so it has no text of its own.
 */
export function Avatar({
  id,
  name,
  size = 'md',
}: {
  id: string | undefined;
  name: string;
  size?: keyof typeof sizes;
}) {
  const photo = dawahPhoto(id);
  if (!photo) return <Monogram name={name} size={size} />;
  return (
    // biome-ignore lint/performance/noImgElement: a static export, served as is (next.config.ts)
    <img
      src={photo}
      alt=""
      width={192}
      height={192}
      loading="lazy"
      decoding="async"
      className={cx(
        'shrink-0 rounded-full bg-paper-sunken object-cover ring-1 ring-rule',
        sizes[size],
      )}
    />
  );
}
