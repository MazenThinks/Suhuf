import { getDawah } from '@/lib/dawah/data';
import { packCatalog, scholarPiece } from '@/lib/dawah/model';

/** /data/dawah/scholars/{id}.json: everything of one scholar's, for their page. */
export const dynamic = 'force-static';
export const dynamicParams = false;

export const generateStaticParams = () =>
  getDawah().scholars.map(({ id }) => ({ file: `${id}.json` }));

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const scholar = getDawah().scholars.find(({ id }) => `${id}.json` === file);
  return scholar
    ? Response.json(packCatalog(scholarPiece(getDawah(), scholar.id)))
    : new Response(null, { status: 404 });
}
