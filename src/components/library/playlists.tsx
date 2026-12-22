'use client';

import { ArrowDown, ArrowUp, Pencil, Play, Plus, Trash2, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button, IconButton } from '@/components/ui/button';
import { say } from '@/components/ui/toast';
import type { Locale } from '@/i18n/routing';
import { formatNumber, surahName } from '@/lib/format';
import { PLAYLIST_NAME_MAX, type Playlist, type PlaylistItem } from '@/lib/library/model';
import type { Recitation } from '@/lib/reciters';
import type { Catalog } from '@/lib/use-catalog';
import { useLibrary, withLibrary } from '@/stores/library';
import { type QueueItem, withEngine } from '@/stores/player';
import { SurahLabel, surahMetas } from './history-list';
import { useLibraryProblem } from './use-library';

const fieldClasses =
  'h-10 w-full min-w-0 rounded-control border border-rule bg-paper-raised px-3 text-ink placeholder:text-ink-muted';

/** The playlist's items that can play now, with their recordings (some may no longer be offered). */
function playable(playlist: Playlist, catalog: Catalog): QueueItem[] {
  return playlist.items.flatMap((item) => {
    const recitation = catalog.findRecitation(item.recitation);
    return recitation ? [{ ...item, recitation }] : [];
  });
}

/**
 * My Library's playlists (spec §4.6): make one, play it, rename it, reorder or remove what it holds,
 * delete it. Play puts the playlist in the player's queue, which plays through it and stops. An item
 * whose recording is no longer offered stays in the playlist, marked, and is skipped.
 */
export function Playlists({ catalog }: { catalog: Catalog | null }) {
  const t = useTranslations('Library');
  const locale = useLocale() as Locale;
  const id = useId();
  const playlists = useLibrary((s) => s.playlists);
  const problem = useLibraryProblem();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);

  const create = () =>
    withLibrary((library) => library.createPlaylist(name)).then(
      (playlist) => {
        if (!playlist) return;
        setName('');
        say(t('created', { name: playlist.name }));
      },
      (error: unknown) => say(problem(error)),
    );

  return (
    <div>
      <form
        className="mt-4 flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor={`${id}-new`} className="text-sm font-semibold">
            {t('newPlaylist')}
          </label>
          <input
            id={`${id}-new`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={PLAYLIST_NAME_MAX}
            required
            autoComplete="off"
            placeholder={t('name')}
            className={fieldClasses}
          />
        </div>
        <Button type="submit" disabled={name.trim() === ''}>
          <Plus aria-hidden="true" strokeWidth={1.5} className="size-4" />
          {t('create')}
        </Button>
      </form>

      {playlists.length === 0 ? (
        <p className="mt-4 text-ink-muted">{t('playlistsEmpty')}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {playlists.map((playlist) => (
            <PlaylistCard
              key={playlist.id}
              playlist={playlist}
              catalog={catalog}
              locale={locale}
              open={editing === playlist.id}
              onToggle={() => setEditing((open) => (open === playlist.id ? null : playlist.id))}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function PlaylistCard({
  playlist,
  catalog,
  locale,
  open,
  onToggle,
}: {
  playlist: Playlist;
  catalog: Catalog | null;
  locale: Locale;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations('Library');
  const tPlayer = useTranslations('Player');
  const id = useId();
  const problem = useLibraryProblem();
  const [newName, setNewName] = useState(playlist.name);
  const items = catalog ? playable(playlist, catalog) : null;
  const skipped = items ? playlist.items.length - items.length : 0;
  const count = playlist.items.length;

  const run = (action: Parameters<typeof withLibrary>[0], done?: string) =>
    withLibrary(action).then(
      () => done && say(done),
      (error: unknown) => say(problem(error)),
    );

  const play = () => {
    if (!items || items.length === 0) return say(t('nothingToPlay'));
    withEngine((engine) => engine.playItems(items));
  };

  const titleOf = (item: PlaylistItem) => {
    const meta = surahMetas[item.surah - 1];
    return meta ? surahName(meta, locale) : String(item.surah);
  };
  const detailOf = (item: PlaylistItem, recitation: Recitation | null) => {
    const parts: string[] = [];
    if (item.from !== undefined && item.to !== undefined) {
      parts.push(
        tPlayer('ayahRange', {
          count: item.to - item.from + 1,
          from: formatNumber(item.from, locale),
          to: formatNumber(item.to, locale),
        }),
      );
    }
    if (recitation) parts.push(recitation.reciter[locale]);
    else if (catalog) parts.push(t('notOffered'));
    return parts.join(' · ');
  };

  return (
    <li className="rounded-sheet border border-rule bg-paper-raised p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {/* On a phone the name has its own row, whole, and the buttons go under it. Its own
            direction: an English name in Arabic is read, and cut, from its beginning. */}
        <div className="min-w-0 flex-1 basis-48">
          <h3 className="flex font-semibold">
            <span dir="auto" className="min-w-0 wrap-anywhere sm:truncate">
              {playlist.name}
            </span>
          </h3>
          <p className="text-sm text-ink-muted">
            {t('itemCount', { count, formatted: formatNumber(count, locale) })}
          </p>
        </div>
        <Button
          size="sm"
          variant="primary"
          disabled={!items || count === 0}
          onClick={play}
          aria-label={t('playPlaylist', { name: playlist.name })}
        >
          <Play aria-hidden="true" strokeWidth={1.5} className="size-4" />
          {t('play')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={open}
          aria-controls={`${id}-edit`}
          aria-label={t('editPlaylist', { name: playlist.name })}
          onClick={onToggle}
          className="aria-expanded:bg-paper-sunken aria-expanded:text-accent"
        >
          <Pencil aria-hidden="true" strokeWidth={1.5} className="size-4" />
          {t('edit')}
        </Button>
        <IconButton
          size="sm"
          label={t('deletePlaylist', { name: playlist.name })}
          icon={<Trash2 aria-hidden="true" strokeWidth={1.5} className="size-4" />}
          onClick={() => {
            if (!window.confirm(t('deleteConfirm', { name: playlist.name }))) return;
            void run(
              (library) => library.deletePlaylist(playlist.id),
              t('deleted', { name: playlist.name }),
            );
          }}
        />
      </div>
      {skipped > 0 && (
        <p className="mt-2 text-sm text-ink-muted">
          {t('skipped', { count: skipped, formatted: formatNumber(skipped, locale) })}
        </p>
      )}

      {open && (
        <div id={`${id}-edit`} className="mt-4 border-t border-rule pt-4">
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void withLibrary((library) => library.renamePlaylist(playlist.id, newName)).then(
                (renamed) => renamed && say(t('renamed', { name: renamed.name })),
                (error: unknown) => say(problem(error)),
              );
            }}
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <label htmlFor={`${id}-name`} className="text-sm font-semibold">
                {t('newName')}
              </label>
              <input
                id={`${id}-name`}
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                maxLength={PLAYLIST_NAME_MAX}
                required
                autoComplete="off"
                className={fieldClasses}
              />
            </div>
            <Button type="submit" disabled={newName.trim() === '' || newName === playlist.name}>
              {t('rename')}
            </Button>
          </form>

          {count === 0 ? (
            <p className="mt-4 text-sm text-ink-muted">{t('playlistEmpty')}</p>
          ) : (
            <ol className="mt-4 space-y-1">
              {playlist.items.map((item, index) => {
                const recitation = catalog?.findRecitation(item.recitation) ?? null;
                const title = titleOf(item);
                return (
                  <li
                    // Items can repeat: their place is what tells them apart.
                    // biome-ignore lint/suspicious/noArrayIndexKey: reordered as a whole on each change
                    key={`${index}-${item.recitation}-${item.surah}`}
                    className="flex items-center gap-1 rounded-control px-2 py-1 hover:bg-paper-sunken"
                  >
                    <span className="w-7 shrink-0 text-center text-sm text-ink-muted">
                      {formatNumber(index + 1, locale)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">
                        <SurahLabel surah={item.surah} />
                      </span>
                      <span className="block truncate text-xs text-ink-muted">
                        {detailOf(item, recitation) || '\u00a0'}
                      </span>
                    </span>
                    <IconButton
                      size="sm"
                      label={tPlayer('moveUp', { title })}
                      disabled={index === 0}
                      onClick={() =>
                        void run((library) => library.moveItem(playlist.id, index, -1))
                      }
                      icon={<ArrowUp aria-hidden="true" strokeWidth={1.5} className="size-4" />}
                    />
                    <IconButton
                      size="sm"
                      label={tPlayer('moveDown', { title })}
                      disabled={index === count - 1}
                      onClick={() => void run((library) => library.moveItem(playlist.id, index, 1))}
                      icon={<ArrowDown aria-hidden="true" strokeWidth={1.5} className="size-4" />}
                    />
                    <IconButton
                      size="sm"
                      label={t('removeItem', { title })}
                      onClick={() => void run((library) => library.removeItem(playlist.id, index))}
                      icon={<X aria-hidden="true" strokeWidth={1.5} className="size-4" />}
                    />
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </li>
  );
}
