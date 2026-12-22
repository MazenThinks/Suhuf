// The Dawah feeds (Atom), for any feed reader: what came lately, from everyone or from one scholar.
// Titles are the channels' own. Server only.
import site from '@content/site.json';
import { type DawahCatalog, listsByVideo, watchHref, youtubeVideo } from './model';

const ENTRIES = 50;

/** Text for XML; control characters aren't allowed in it even escaped. */
export const xml = (text: string) =>
  text
    // biome-ignore lint/suspicious/noControlCharactersInRegex: exactly the ones XML 1.0 refuses
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const instant = (date: string) => (date.includes('T') ? date : `${date}T00:00:00Z`);

export function dawahFeed(
  catalog: DawahCatalog,
  scholarId: string | null,
  title: string,
  address: string | null = site.url,
): string {
  const lists = listsByVideo(catalog);
  const names = new Map(catalog.scholars.map((s) => [s.id, s.name.ar]));
  const entries = catalog.videos
    .map((video, at) => ({ video, lists: lists.get(at) ?? [] }))
    // One whose day isn't known is no news.
    .filter(
      ({ video }) => video.added && (scholarId === null || video.scholars.includes(scholarId)),
    )
    .sort((a, b) => (a.video.added < b.video.added ? 1 : a.video.added > b.video.added ? -1 : 0))
    .slice(0, ENTRIES);
  const kinds = (found: (typeof entries)[number]) => [
    ...new Set([
      ...found.lists.map((l) => l.kind),
      ...(found.video.kind ? [found.video.kind] : []),
    ]),
  ];
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="ar">
  <id>tag:suhuf,2026:dawah${scholarId ? `:${scholarId}` : ''}</id>
  <title>${xml(title)}</title>
  <updated>${instant(entries[0]?.video.added ?? catalog.checked ?? '2026-12-22')}</updated>
${address ? `  <link rel="alternate" href="${xml(address)}/ar/dawah/"/>\n` : ''}${entries
  .map(
    (found) => `  <entry>
    <id>yt:video:${found.video.id}</id>
    <title>${xml(found.video.title.ar)}</title>
    <link rel="alternate" href="${xml(
      address ? `${address}/ar${watchHref(found.video.id)}` : youtubeVideo(found.video.id),
    )}"/>
    <published>${instant(found.video.published ?? found.video.added)}</published>
    <updated>${instant(found.video.added)}</updated>
${found.video.scholars.map((id) => `    <author><name>${xml(names.get(id) ?? id)}</name></author>\n`).join('')}${kinds(
  found,
)
  .map((kind) => `    <category term="${kind}"/>\n`)
  .join('')}${
  found.lists.length > 0
    ? `    <summary>${xml(found.lists.map((l) => l.title.ar).join('، '))}</summary>\n`
    : ''
}  </entry>
`,
  )
  .join('')}</feed>
`;
}
