'use client';

import featuredFile from '@content/featured.json';
import { Check, Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ReciterAvatar } from '@/components/reciters/reciter-avatar';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import type { Locale } from '@/i18n/routing';
import { focusInPlace } from '@/lib/focus';
import { formatNumber } from '@/lib/format';
import {
  groupByInitial,
  matchesReciter,
  parseReciterQuery,
  sortReciters,
} from '@/lib/reciter-search';
import type { Sheikh } from '@/lib/sheikhs';

const FEATURED: readonly string[] = featuredFile.reciters;

/**
 * Choosing a reciter (spec §4.3): Sheikhs by name only, never one entry per recording. A search
 * field, then the Sheikh chosen now and the owner's featured Sheikhs, pinned (the owner's eleventh
 * pass), and every Sheikh in sections by first letter, each by name alone (the choice between a
 * Sheikh's recordings comes once the Sheikh is chosen). Every Sheikh is listed (the owner's tenth
 * pass): one without a recording of the Surah being read says so under their name. The list
 * scrolls inside its container (never the page once it reaches an end); the search stays above.
 */
export function SheikhList({
  sheikhs,
  current,
  missing,
  onPick,
  searchRef,
}: {
  sheikhs: readonly Sheikh[];
  /** The Sheikh chosen now (reciter code). */
  current: string | null;
  /** Sheikhs with no recording of the Surah being read (reciter codes). */
  missing?: ReadonlySet<string>;
  onPick: (sheikh: Sheikh) => void;
  searchRef: RefObject<HTMLInputElement | null>;
}) {
  const tReciters = useTranslations('Reciters');
  const locale = useLocale() as Locale;
  const id = useId();
  const [query, setQuery] = useState('');

  const parsed = useMemo(() => parseReciterQuery(query), [query]);
  const matches = useMemo(
    () =>
      sortReciters(
        sheikhs.filter((s) => matchesReciter(s, parsed)),
        locale,
      ),
    [sheikhs, parsed, locale],
  );
  const sections = useMemo(() => {
    if (parsed) return [];
    const chosen = sheikhs.find((s) => s.code === current);
    // The owner's featured Sheikhs (content/featured.json), in their order, after the one chosen.
    const featured = FEATURED.flatMap((code) => {
      const found = code === current ? undefined : sheikhs.find((s) => s.code === code);
      return found ? [found] : [];
    });
    return [
      ...(chosen ? [{ key: 'selected', title: tReciters('selected'), sheikhs: [chosen] }] : []),
      ...(featured.length > 0
        ? [{ key: 'featured', title: tReciters('featured'), sheikhs: featured }]
        : []),
      ...groupByInitial(sheikhs, locale).map((group) => ({
        key: `letter-${group.initial}`,
        title: group.initial,
        sheikhs: group.reciters,
      })),
    ];
  }, [sheikhs, parsed, locale, current, tReciters]);

  // One stop for the Tab key: the option last moved to (else the chosen Sheikh, else the first);
  // the arrow keys move between options (lib: keyboard pattern of a listbox).
  const listRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const optionId = (section: string, code: string) => `${id}-${section}-${code}`;
  const optionIds = parsed
    ? matches.map((s) => optionId('match', s.code))
    : sections.flatMap((section) => section.sheikhs.map((s) => optionId(section.key, s.code)));
  const currentId = parsed
    ? matches.some((s) => s.code === current) && current
      ? optionId('match', current)
      : null
    : (sections.find((section) => section.sheikhs.some((s) => s.code === current)) &&
        current &&
        optionId(
          sections.find((section) => section.sheikhs.some((s) => s.code === current))?.key ?? '',
          current,
        )) ||
      null;
  const tabStop =
    active && optionIds.includes(active) ? active : (currentId ?? optionIds[0] ?? null);
  const typed = useRef({ text: '', at: 0 });

  const moveTo = (target: string | undefined) => {
    if (!target) return;
    setActive(target);
    focusInPlace(document.getElementById(target));
  };
  const onListKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabStop ? optionIds.indexOf(tabStop) : -1;
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[event.key];
    if (step !== undefined) {
      event.preventDefault();
      typed.current.text = '';
      moveTo(optionIds[Math.min(optionIds.length - 1, Math.max(0, index + step))]);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      typed.current.text = '';
      moveTo(event.key === 'Home' ? optionIds[0] : optionIds.at(-1));
    } else if (event.key.length === 1 && /\S/.test(event.key) && !event.ctrlKey && !event.metaKey) {
      // Type to find: the next Sheikh whose name starts with the letters typed in the last second.
      // The same letter again goes on to the next name with it.
      const now = Date.now();
      const key = event.key.toLowerCase();
      const recent = now - typed.current.at < 1000 ? typed.current.text : '';
      const text = recent === key ? key : recent + key;
      typed.current = { text, at: now };
      // Longer letters may still fit the Sheikh already reached; one letter looks past it.
      const from = text.length > 1 ? Math.max(index, 0) : index + 1;
      const order = [...optionIds.slice(from), ...optionIds.slice(0, from)];
      const found = order.find((option) =>
        document.getElementById(option)?.dataset.name?.toLowerCase().startsWith(typed.current.text),
      );
      if (found) {
        event.preventDefault();
        moveTo(found);
      }
    }
  };

  const listbox = (children: ReactNode) => (
    <div
      ref={listRef}
      role="listbox"
      aria-label={tReciters('listLabel')}
      aria-describedby={`${id}-keys`}
      onKeyDown={onListKey}
    >
      {children}
    </div>
  );

  const row = (sheikh: Sheikh, section: string) => {
    const isCurrent = sheikh.code === current;
    const option = optionId(section, sheikh.code);
    const name = locale === 'ar' ? sheikh.ar : sheikh.en;
    const absent = missing?.has(sheikh.code) ?? false;
    return (
      <div
        key={option}
        id={option}
        role="option"
        aria-selected={isCurrent}
        // Named by the Sheikh alone; the note under the name is its description.
        aria-label={absent ? name : undefined}
        aria-describedby={absent ? `${option}-note` : undefined}
        tabIndex={option === tabStop ? 0 : -1}
        data-name={name}
        onClick={() => {
          setActive(option);
          onPick(sheikh);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            setActive(option);
            onPick(sheikh);
          }
        }}
        onFocus={() => setActive(option)}
        className="group flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-control px-3 py-1.5 text-start transition-colors duration-150 hover:bg-paper-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent aria-selected:bg-accent-soft"
      >
        <ReciterAvatar code={sheikh.code} name={name} size="xs" fallback="space" />
        <span className="min-w-0 flex-1">
          <span className="block group-aria-selected:font-semibold">
            {locale === 'ar' ? sheikh.ar : <bdi lang="en">{sheikh.en}</bdi>}
          </span>
          {absent && (
            <span id={`${option}-note`} className="block text-xs text-ink-muted">
              {tReciters('notInSurah')}
            </span>
          )}
        </span>
        {isCurrent && (
          <Check aria-hidden="true" strokeWidth={1.5} className="size-5 shrink-0 text-accent" />
        )}
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-3 pt-3 pb-2">
        <div className="relative">
          <label htmlFor={`${id}-q`} className="sr-only">
            {tReciters('searchLabel')}
          </label>
          <Search
            aria-hidden="true"
            strokeWidth={1.5}
            className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted"
          />
          <input
            ref={searchRef}
            id={`${id}-q`}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              // Down from the search: into the list, at its Tab stop.
              if (event.key === 'ArrowDown' && tabStop) {
                event.preventDefault();
                moveTo(tabStop);
              }
            }}
            aria-describedby={`${id}-keys`}
            placeholder={tReciters('searchPlaceholder')}
            autoComplete="off"
            spellCheck={false}
            className="h-10 w-full rounded-control border border-rule bg-paper-raised ps-10 pe-3 text-ink placeholder:text-ink-muted"
          />
        </div>
        {parsed && (
          <p role="status" className="sr-only">
            {tReciters('count', {
              count: matches.length,
              formatted: formatNumber(matches.length, locale),
            })}
          </p>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3">
        {parsed ? (
          matches.length === 0 ? (
            <div className="px-1">
              <Notice
                kind="empty"
                action={
                  <Button
                    size="sm"
                    onClick={() => {
                      setQuery('');
                      focusInPlace(searchRef.current);
                    }}
                  >
                    {tReciters('clear')}
                  </Button>
                }
              >
                {tReciters('empty', { query: query.trim() })}
              </Notice>
            </div>
          ) : (
            listbox(matches.map((sheikh) => row(sheikh, 'match')))
          )
        ) : (
          listbox(
            sections.map((section) => (
              // biome-ignore lint/a11y/useSemanticElements: a group of a listbox's options (an <optgroup> belongs to a <select>)
              <div key={section.key} role="group" aria-label={section.title} className="mb-3">
                {/* Its name is the group's label; shown, not read twice. */}
                <div
                  aria-hidden="true"
                  className="sticky top-0 z-10 bg-paper px-2 py-1 text-sm font-semibold text-accent"
                >
                  {section.title}
                </div>
                {section.sheikhs.map((sheikh) => row(sheikh, section.key))}
              </div>
            )),
          )
        )}
        <p id={`${id}-keys`} className="sr-only">
          {tReciters('listKeys')}
        </p>
      </div>
    </div>
  );
}
