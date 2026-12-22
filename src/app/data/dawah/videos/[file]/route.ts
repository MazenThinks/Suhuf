import { getDawah } from '@/lib/dawah/data';
import { type DawahCatalog, packCatalog, VIDEO_FILES, videoPieces } from '@/lib/dawah/model';

/** /data/dawah/videos/{0 to 63}.json: some of the videos, with what a video's page shows of each. */
export const dynamic = 'force-static';
export const dynamicParams = false;

export const generateStaticParams = () =>
  Array.from({ length: VIDEO_FILES }, (_, i) => ({ file: `${i}.json` }));

let pieces: DawahCatalog[] | null = null;

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  pieces ??= videoPieces(getDawah());
  const piece = pieces[Number.parseInt((await params).file, 10)];
  return piece ? Response.json(packCatalog(piece)) : new Response(null, { status: 404 });
}
