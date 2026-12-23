'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useStartAtTop } from '@/lib/start-at-top';

/**
 * A section's search and filters, held in the address: a result can be shared, and "back" returns to
 * it. `read` and `write` are the section's own (the same functions every time); `params` is null
 * while the page is still being drawn on the server.
 */
export function useAddressSearch<Filters>(
  params: URLSearchParams | null,
  read: (params: URLSearchParams) => { query: string; filters: Filters },
  write: (query: string, filters: Filters) => string,
) {
  const address = params?.toString() ?? '';
  useStartAtTop(address);
  const { query: asked, filters } = useMemo(
    () => read(new URLSearchParams(address)),
    [address, read],
  );
  const [query, setQuery] = useState(asked);

  // The filters as the address has them this moment: a choice made just now may not be drawn yet.
  const current = () => read(new URLSearchParams(window.location.search)).filters;
  const written = useRef(asked);
  const go = (nextQuery: string, next: Filters) => {
    written.current = nextQuery.trim();
    const search = write(nextQuery, next).split('?')[1];
    window.history.replaceState(null, '', search ? `?${search}` : window.location.pathname);
  };
  // Typing reaches the address after a pause; an address that changed by itself reaches the field.
  const latest = useRef((_typed: string) => {});
  latest.current = (typed) => go(typed, current());
  useEffect(() => {
    if (query.trim() === asked) return;
    const timer = setTimeout(() => latest.current(query), 250);
    return () => clearTimeout(timer);
  }, [query, asked]);
  useEffect(() => {
    if (asked === written.current) return;
    written.current = asked;
    setQuery(asked);
  }, [asked]);

  return {
    /** What is in the field, and what the address asks for (the field's, a moment later). */
    query,
    setQuery,
    asked,
    filters,
    set: (change: Partial<Filters>) => go(query, { ...current(), ...change }),
    clear: (none: Filters) => {
      setQuery('');
      go('', none);
    },
  };
}
