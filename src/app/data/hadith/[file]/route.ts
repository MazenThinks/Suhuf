import { routing } from '@/i18n/routing';
import {
  chunkCount,
  getCards,
  getHadithChunk,
  getHadithTexts,
  getPackedList,
} from '@/lib/hadith/data';

/**
 * The Hadith section's data (lib/hadith/model.ts), written as static files at build time:
 * /data/hadith/list-ar.json, text-ar.json, card-ar-1.json and ar-1.json onwards, and the same in
 * English.
 * HadeethEnc's texts, unchanged, each file with its version block (their terms ask for both);
 * scripts/verify-hadith-export.mjs checks every text against the snapshot.
 */
export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.flatMap((locale) => [
    { file: `list-${locale}.json` },
    { file: `text-${locale}.json` },
    ...Array.from({ length: chunkCount() }, (_, i) => [
      { file: `${locale}-${i + 1}.json` },
      { file: `card-${locale}-${i + 1}.json` },
    ]).flat(),
  ]);
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const [, kind, name] =
    /^(list|text|card-ar|card-en|ar|en)-(ar|en|\d{1,4})\.json$/.exec((await params).file) ?? [];
  const locale = routing.locales.find((l) => l === name);
  if (kind === 'list' && locale) return Response.json(getPackedList(locale));
  if (kind === 'text' && locale) return Response.json(getHadithTexts(locale));
  const language = routing.locales.find((l) => l === kind?.replace('card-', ''));
  const chunk = Number(name);
  if (!language || !(chunk >= 1 && chunk <= chunkCount())) {
    return new Response('Not found', { status: 404 });
  }
  return Response.json(
    kind?.startsWith('card-') ? getCards(language, chunk) : getHadithChunk(language, chunk),
  );
}
