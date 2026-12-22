'use client';

import { useTranslations } from 'next-intl';
import { Switch } from '@/components/ui/switch';
import { cx } from '@/lib/cx';
import { choose, useDawahChoices } from '@/lib/dawah/seen';

/**
 * A video's own picture, from YouTube: only for a reader who turned pictures on, so that opening a
 * page asks nothing of Google (spec §4.8). Beside the title, so it has no text of its own.
 */
export function Picture({ video, className }: { video: string; className?: string }) {
  if (!useDawahChoices().pictures) return null;
  return (
    // biome-ignore lint/performance/noImgElement: YouTube's own file, shown as it is
    <img
      src={`https://i.ytimg.com/vi/${video}/mqdefault.jpg`}
      alt=""
      width={320}
      height={180}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className={cx('aspect-video bg-paper-sunken object-cover', className)}
    />
  );
}

export function PicturesSwitch() {
  const t = useTranslations('Dawah');
  const { pictures } = useDawahChoices();
  return (
    <div>
      <Switch checked={pictures} onChange={(on) => choose({ pictures: on })}>
        {t('pictures')}
      </Switch>
      <p className="mt-1 text-sm text-ink-muted">{t('picturesNote')}</p>
    </div>
  );
}
