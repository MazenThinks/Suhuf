import { getDawah } from '@/lib/dawah/data';
import { listPiece, packCatalog } from '@/lib/dawah/model';

/** /data/dawah/lists/{id}.json: one playlist or show, with all its videos. */
export const dynamic = 'force-static';
export const dynamicParams = false;

export const generateStaticParams = () =>
  getDawah().lists.map(({ id }) => ({ file: `${id}.json` }));

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const list = getDawah().lists.find(({ id }) => `${id}.json` === file);
  return list
    ? Response.json(packCatalog(listPiece(getDawah(), list)))
    : new Response(null, { status: 404 });
}
