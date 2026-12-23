/**
 * Searching the Dawah library, in the browser: every word asked for is looked for in a video's
 * title, its playlists' and its scholars' names, in either language, ignoring marks and letter
 * variants (as the Hadith search does). Matching only: titles are shown as their channel wrote them.
 */
import { foldText } from '@/lib/hadith/search';
import {
  type DawahCatalog,
  type DawahFilters,
  type DawahList,
  isOfType,
  LIST_KINDS,
  listsByVideo,
  type Titled,
} from './model';

const both = ({ ar, en }: Titled) => `${ar} ${en ?? ''}`;

type Index = {
  lists: Map<number, DawahList[]>;
  videoText: string[];
  titles: string[];
  listText: Map<string, string>;
};
const indexes = new WeakMap<DawahCatalog, Index>();

/** Folding every title takes a moment: once for a catalog. */
function indexOf(catalog: DawahCatalog): Index {
  let index = indexes.get(catalog);
  if (!index) {
    const lists = listsByVideo(catalog);
    const names = new Map(catalog.scholars.map((s) => [s.id, foldText(both(s.name))]));
    const people = (ids: string[]) => ids.map((id) => names.get(id)).join(' ');
    const listText = new Map(
      catalog.lists.map((list) => [
        list.id,
        `${foldText(both(list.title))} ${list.book ? foldText(both(list.book)) : ''} ${people(list.scholars)}`,
      ]),
    );
    const titles = catalog.videos.map((v) => foldText(both(v.title)));
    index = {
      lists,
      listText,
      titles,
      videoText: catalog.videos.map((v, at) =>
        [
          titles[at],
          people(v.scholars),
          ...(lists.get(at) ?? []).map((l) => listText.get(l.id)),
        ].join(' '),
      ),
    };
    indexes.set(catalog, index);
  }
  return index;
}

/** Whether a name has every word asked for: the scholars and shows a search is about. */
export function isNamed(name: Titled, query: string) {
  const text = foldText(both(name));
  const words = foldText(query).split(' ').filter(Boolean);
  return words.length > 0 && words.every((word) => text.includes(word));
}

export type DawahFound = { lists: DawahList[]; videos: number[] };

/**
 * The playlists and the videos a search and its filters leave. Videos whose own title has the words
 * together come first, then those whose title has them all, then the rest; newest first in each.
 */
export function searchDawah(
  catalog: DawahCatalog,
  query: string,
  { scholar, type }: Pick<DawahFilters, 'scholar' | 'type'>,
): DawahFound {
  const index = indexOf(catalog);
  const phrase = foldText(query);
  const words = phrase ? phrase.split(' ') : [];
  const has = (text: string) => words.every((word) => text.includes(word));
  const kind = LIST_KINDS.find((k) => k === type) ?? null;

  const lists =
    type === 'short' || type === 'all'
      ? []
      : catalog.lists.filter(
          (list) =>
            (scholar === null || list.scholars.includes(scholar)) &&
            (kind === null || list.kind === kind) &&
            has(index.listText.get(list.id) ?? ''),
        );
  const videos: { at: number; score: number }[] = [];
  catalog.videos.forEach((video, at) => {
    if (scholar !== null && !video.scholars.includes(scholar)) return;
    if (type !== null && type !== 'all' && !isOfType(video, index.lists.get(at), type)) return;
    if (!has(index.videoText[at] ?? '')) return;
    const title = index.titles[at] ?? '';
    videos.push({ at, score: title.includes(phrase) ? 2 : has(title) ? 1 : 0 });
  });
  return {
    lists,
    videos: videos.sort((a, b) => b.score - a.score || a.at - b.at).map((v) => v.at),
  };
}
