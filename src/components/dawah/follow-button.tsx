'use client';

import { Check, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { say } from '@/components/ui/toast';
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
  primary = false,
  className,
}: {
  /** A scholar's id, or channels' (a show may have several). */
  ids: readonly string[];
  /** In the interface's language, for screen readers and the confirmation. */
  name: string;
  /** All of the library's. */
  channels: readonly SourceChannel[];
  /** The page's main action, while it is not followed. */
  primary?: boolean;
  className?: string;
}) {
  const t = useTranslations('Dawah');
  const { follows } = useDawahChoices();
  const on = ids.every((id) => isFollowed(follows, id, channels));
  const Icon = on ? Check : Plus;
  return (
    <Button
      size={primary ? 'md' : 'sm'}
      variant={primary && !on ? 'primary' : 'secondary'}
      aria-pressed={on}
      onClick={() => {
        const next = ids.reduce<readonly string[]>(
          (kept, id) => withFollow(kept, id, !on, channels),
          current().follows,
        );
        choose({ follows: next });
        if (!on) say(t('followed', { name }));
      }}
      className={className}
    >
      <Icon aria-hidden="true" strokeWidth={2} className="size-4 shrink-0" />
      {on ? t('following') : t('follow')}
      <span className="sr-only">{name}</span>
    </Button>
  );
}
