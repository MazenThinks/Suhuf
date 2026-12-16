'use client';

import { useCatalog } from '@/lib/use-catalog';
import { useLibrary } from '@/stores/library';
import { HistoryList } from './history-list';

const SHOWN = 3;

/** The latest Surahs of the listening history, for the home page (continue-listening.tsx). */
export default function HomeHistory() {
  const catalog = useCatalog();
  const history = useLibrary((s) => s.history);
  return <HistoryList entries={history.slice(0, SHOWN)} catalog={catalog} removable={false} />;
}
