'use client';

import { ListMusic, Plus, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { Button, IconButton } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SkeletonLines } from '@/components/ui/skeleton';
import { say } from '@/components/ui/toast';
import { formatNumber } from '@/lib/format';
import { PLAYLIST_NAME_MAX, type PlaylistItem } from '@/lib/library/model';
import { useLibrary, withLibrary } from '@/stores/library';
import { useLibraryProblem, useLibraryStatus } from './use-library';

/**
 * Adds Surahs (a reciter page's row, the player's queue) to a playlist of My Library, or to a new
 * one named here (spec §4.6). A native modal <dialog>: it keeps focus inside, closes on Escape and
 * gives focus back to the button that opened it. Loaded on first use.
 */
export default function PlaylistDialog({
  items,
  title,
  subject,
  onClose,
}: {
  items: PlaylistItem[];
  /** The dialog's title: "Add to a playlist", "Save the queue as a playlist". */
  title: string;
  /** What is being added, in a line under the title. */
  subject: string;
  onClose: () => void;
}) {
  const t = useTranslations('Library');
  const tStates = useTranslations('States');
  const locale = useLocale();
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const status = useLibraryStatus();
  const playlists = useLibrary((s) => s.playlists);
  const problem = useLibraryProblem();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const close = () => ref.current?.close();
  const count = (n: number) => t('itemCount', { count: n, formatted: formatNumber(n, locale) });

  const addTo = (playlistId: string, playlistName: string) => {
    setBusy(true);
    withLibrary((library) => library.addToPlaylist(playlistId, items)).then(
      () => {
        say(t('addedTo', { name: playlistName }));
        close();
      },
      (error: unknown) => {
        setBusy(false);
        say(problem(error, true));
      },
    );
  };

  const create = () => {
    setBusy(true);
    withLibrary((library) => library.createPlaylist(name, items)).then(
      (playlist) => {
        setBusy(false);
        if (!playlist) return;
        say(t('created', { name: playlist.name }));
        close();
      },
      (error: unknown) => {
        setBusy(false);
        say(problem(error));
      },
    );
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-subject`}
      onClose={onClose}
      className="m-auto max-h-[85dvh] w-[min(28rem,calc(100vw-2rem))] rounded-sheet border border-rule bg-paper p-0 text-ink shadow-float backdrop:bg-ink/40"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex items-start justify-between gap-3 border-b border-rule px-5 py-3">
          <div className="min-w-0">
            <h2 id={`${id}-title`} className="text-lg font-semibold">
              {title}
            </h2>
            <p id={`${id}-subject`} className="text-sm text-ink-muted">
              {subject}
            </p>
          </div>
          <IconButton
            label={t('close')}
            onClick={close}
            icon={<X aria-hidden="true" strokeWidth={1.5} className="size-5" />}
          />
        </header>

        <div className="overflow-y-auto px-5 py-4">
          {status === 'unavailable' ? (
            <Notice kind="info">{t('unavailable')}</Notice>
          ) : status !== 'ready' ? (
            <SkeletonLines label={tStates('loading')} widths={['60%', '80%']} />
          ) : (
            <>
              <h3 className="text-sm font-semibold">{t('yourPlaylists')}</h3>
              {playlists.length === 0 ? (
                <p className="mt-2 text-sm text-ink-muted">{t('noPlaylists')}</p>
              ) : (
                <ul className="mt-2 space-y-1">
                  {playlists.map((playlist) => (
                    <li key={playlist.id}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => addTo(playlist.id, playlist.name)}
                        className="flex w-full items-center gap-3 rounded-control px-2 py-2 text-start hover:bg-paper-sunken disabled:text-ink-faint"
                      >
                        <ListMusic
                          aria-hidden="true"
                          strokeWidth={1.5}
                          className="size-5 shrink-0 text-ink-muted"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex font-semibold">
                            <span dir="auto" className="min-w-0 wrap-anywhere sm:truncate">
                              {playlist.name}
                            </span>
                          </span>
                          <span className="block text-xs text-ink-muted">
                            {count(playlist.items.length)}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <form
                className="mt-5 border-t border-rule pt-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  create();
                }}
              >
                <label htmlFor={`${id}-name`} className="text-sm font-semibold">
                  {t('newPlaylist')}
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  <input
                    id={`${id}-name`}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={PLAYLIST_NAME_MAX}
                    required
                    autoComplete="off"
                    placeholder={t('name')}
                    className="h-10 min-w-0 flex-1 rounded-control border border-rule bg-paper-raised px-3 text-ink placeholder:text-ink-muted"
                  />
                  <Button type="submit" variant="primary" disabled={busy || name.trim() === ''}>
                    <Plus aria-hidden="true" strokeWidth={1.5} className="size-4" />
                    {t('createAndAdd')}
                  </Button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
