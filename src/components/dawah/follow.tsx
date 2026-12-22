'use client';

import { BellRing, Copy, ExternalLink, Rss } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { say } from '@/components/ui/toast';
import { type Channel, youtubeChannel } from '@/lib/dawah/model';
import { choose, useDawahChoices } from '@/lib/dawah/seen';
import { Day } from './video-row';

const icon = 'mt-0.5 size-5 shrink-0 text-ink-muted';

/** YouTube's page for a channel, in a new tab. */
export function ChannelLinks({ channels }: { channels: readonly Channel[] }) {
  const t = useTranslations('Dawah');
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 pointer-coarse:gap-y-5">
      {channels.map((channel) => (
        <li key={channel.id} className="min-w-0">
          <a
            href={youtubeChannel(channel.id)}
            target="_blank"
            rel="noreferrer"
            className="touch-area inline-flex items-center gap-2 text-sm text-accent underline underline-offset-4"
          >
            <span className="min-w-0 wrap-break-word">
              {t.rich('channelOnYoutube', { title: () => <bdi dir="auto">{channel.title}</bdi> })}
            </span>
            <ExternalLink aria-hidden="true" strokeWidth={1.5} className="size-4 shrink-0" />
            <span className="sr-only">{t('newTab')}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * How to hear of new videos, honestly: Suhuf has no server to send anything from. A mark in its own
 * menu, a feed for a feed reader, and YouTube's bell.
 */
export function Follow({
  feed,
  channels,
  checked,
  each = false,
  partial = false,
}: {
  feed: string;
  channels: readonly Channel[];
  /** The day of the oldest reading. */
  checked: string | null;
  /** Of everyone's channels, read on different days. */
  each?: boolean;
  /** Not all of the channels' videos are here. */
  partial?: boolean;
}) {
  const t = useTranslations('Dawah');
  const id = useId();
  const { mark } = useDawahChoices();
  const copy = async () => {
    const address = new URL(feed, window.location.href).href;
    try {
      await navigator.clipboard.writeText(address);
      say(t('copied'));
    } catch {
      say(t('copyFailed', { address }));
    }
  };
  return (
    <section
      aria-labelledby={id}
      className="mt-12 rounded-sheet border border-rule bg-paper-raised p-4 sm:p-6"
    >
      <h2 id={id} className="text-lg font-semibold">
        {t('updatesTitle')}
      </h2>
      <p className="mt-1 text-ink-muted">{t('updatesBody')}</p>
      <ul className="mt-4 space-y-5">
        <li>
          <Switch checked={mark} onChange={(on) => choose({ mark: on })} className="text-start">
            {t('updatesMark')}
          </Switch>
          <p className="mt-1 text-sm text-ink-muted">{t('updatesMarkNote')}</p>
        </li>
        <li className="flex gap-3">
          <Rss aria-hidden="true" strokeWidth={1.5} className={icon} />
          <div className="min-w-0">
            <p>{t('updatesFeed')}</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2 pointer-coarse:gap-y-5">
              <a
                href={feed}
                className="touch-area inline-block text-sm text-accent underline underline-offset-4"
              >
                <bdi dir="ltr">{feed}</bdi>
              </a>
              <Button size="sm" onClick={copy}>
                <Copy aria-hidden="true" strokeWidth={1.5} className="size-4" />
                {t('copyFeed')}
              </Button>
            </p>
          </div>
        </li>
        <li className="flex gap-3">
          <BellRing aria-hidden="true" strokeWidth={1.5} className={icon} />
          <div className="min-w-0">
            <p>{t('updatesYoutube')}</p>
            <div className="mt-2">
              <ChannelLinks channels={channels} />
            </div>
          </div>
        </li>
      </ul>
      {checked && (
        <p className="mt-5 border-t border-rule pt-3 text-sm text-ink-muted">
          {t.rich(each ? 'checkedSince' : 'checked', { date: () => <Day day={checked} /> })}
          {partial && ` ${t('partial')}`}
        </p>
      )}
    </section>
  );
}
