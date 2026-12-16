'use client';

import { Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useDeferredValue, useId, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import type { Locale } from '@/i18n/routing';
import { formatNumber } from '@/lib/format';
import type { ReciterSummary } from '@/lib/reciter-library';
import { groupByInitial, matchesReciter, parseReciterQuery } from '@/lib/reciter-search';
import { ReciterRow } from './reciter-row';

/**
 * The reciters library (spec §4.3): a search field, the live count, then every reciter in
 * alphabetical sections in the interface language. The static HTML is the full list; searching
 * filters it in place.
 */
export function ReciterIndex({ reciters }: { reciters: ReciterSummary[] }) {
  const t = useTranslations('Reciters');
  const locale = useLocale() as Locale;
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);

  const groups = useMemo(() => {
    const parsed = parseReciterQuery(deferred);
    return groupByInitial(
      reciters.filter((r) => matchesReciter(r, parsed)),
      locale,
    );
  }, [reciters, deferred, locale]);
  const count = groups.reduce((sum, group) => sum + group.reciters.length, 0);

  const clear = () => {
    setQuery('');
    inputRef.current?.focus();
  };

  return (
    <div className="mt-8">
      <div className="relative max-w-reading">
        <label htmlFor={`${id}-q`} className="sr-only">
          {t('searchLabel')}
        </label>
        <Search
          aria-hidden="true"
          strokeWidth={1.5}
          className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted"
        />
        <input
          ref={inputRef}
          id={`${id}-q`}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('searchPlaceholder')}
          aria-describedby={`${id}-hint`}
          autoComplete="off"
          spellCheck={false}
          className="h-12 w-full rounded-sheet border border-rule bg-paper-raised ps-11 pe-3 text-ink placeholder:text-ink-muted"
        />
        <p id={`${id}-hint`} className="sr-only">
          {t('searchHint')}
        </p>
      </div>

      <p role="status" className="mt-6 text-sm text-ink-muted">
        {t('count', { count, formatted: formatNumber(count, locale) })}
      </p>

      <div className="mt-3">
        {count === 0 ? (
          <Notice
            kind="empty"
            action={
              <Button size="sm" onClick={clear}>
                {t('clear')}
              </Button>
            }
          >
            {t('empty', { query: query.trim() })}
          </Notice>
        ) : (
          groups.map((group) => {
            const headingId = `${id}-letter-${group.initial}`;
            return (
              <section key={group.initial} aria-labelledby={headingId} className="mt-8 first:mt-0">
                <h2
                  id={headingId}
                  className="border-b border-rule pb-2 text-lg font-semibold text-accent"
                >
                  {group.initial}
                </h2>
                <ul>
                  {group.reciters.map((reciter) => (
                    <ReciterRow key={reciter.code} reciter={reciter} />
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
