'use client';

import { Check, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { say } from '@/components/ui/toast';
import { cx } from '@/lib/cx';
import { isFollowed, withFollow } from '@/lib/dawah/follows';
import type { SourceChannel } from '@/lib/dawah/model';
import { choose, current, useDawahChoices } from '@/lib/dawah/seen';

/**
 * Follow a scholar, a show or one channel, on this device (lib/dawah/follows.ts): the section opens
 * on what those have posted. It sends nothing, and says nothing of notifications.
 */
export function FollowButton({
  ids,
  name,
  channels,
  look = 'button',
  className,
}: {
  /** A scholar's id, or channels' (a show may have several). */
  ids: readonly string[];
  /** In the interface's language, for screen readers and the confirmation. */
  name: string;
  /** All of the library's. */
  channels: readonly SourceChannel[];
  /**
   * `primary`: the page's main action, while it is not followed. `quiet`: on every post, so without
   * a box. `icon`: in a narrow column, a round one without words.
   */
  look?: 'button' | 'primary' | 'quiet' | 'icon';
  className?: string;
}) {
  const t = useTranslations('Dawah');
  const { follows } = useDawahChoices();
  const on = ids.every((id) => isFollowed(follows, id, channels));
  const Icon = on ? Check : Plus;
  const icon = look === 'icon';
  return (
    <Button
      size={look === 'primary' ? 'md' : 'sm'}
      variant={look === 'primary' && !on ? 'primary' : look === 'quiet' ? 'ghost' : 'secondary'}
      title={icon ? `${on ? t('following') : t('follow')} ${name}` : undefined}
      aria-pressed={on}
      onClick={() => {
        const next = ids.reduce<readonly string[]>(
          (kept, id) => withFollow(kept, id, !on, channels),
          current().follows,
        );
        choose({ follows: next });
        if (!on) say(t('followed', { name }));
      }}
      className={cx('shrink-0', icon && 'size-9! rounded-full p-0!', className)}
    >
      <Icon aria-hidden="true" strokeWidth={2} className="size-4 shrink-0" />
      <span className={icon ? 'sr-only' : undefined}>{on ? t('following') : t('follow')}</span>
      <span className="sr-only">{name}</span>
    </Button>
  );
}
