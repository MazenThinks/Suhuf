import { CHUNK_COUNT } from '@/lib/mushaf';
import { getMushafChunk } from '@/lib/quran';

/**
 * The Mushaf in chunks of ten pages (/data/mushaf/1.json to /61.json), written as static files at
 * build time for the reader to load as it goes (lib/mushaf.ts). Tanzil's text, unchanged, with
 * their copyright block; scripts/verify-quran-export.mjs checks every Ayah against Tanzil.
 */
export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return Array.from({ length: CHUNK_COUNT }, (_, i) => ({ file: `${i + 1}.json` }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const match = /^(\d{1,2})\.json$/.exec((await params).file);
  const chunk = match ? Number(match[1]) : 0;
  if (chunk < 1 || chunk > CHUNK_COUNT) return new Response('Not found', { status: 404 });
  return Response.json(getMushafChunk(chunk));
}
