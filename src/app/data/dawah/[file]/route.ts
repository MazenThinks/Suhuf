import { getDawah, RECENT_VIDEOS, updatesOf } from '@/lib/dawah/data';
import { newestPiece, packCatalog } from '@/lib/dawah/model';

/**
 * The Dawah section's data, as static files: /data/dawah/catalog.json (everything, for the search),
 * recent.json (the newest videos, for the feed) and updates.json (the newest arrivals, small).
 */
export const dynamic = 'force-static';
export const dynamicParams = false;

const files: Record<string, () => object> = {
  'catalog.json': () => packCatalog(getDawah()),
  'recent.json': () => packCatalog(newestPiece(getDawah(), RECENT_VIDEOS)),
  'updates.json': () => updatesOf(getDawah()),
};

export const generateStaticParams = () => Object.keys(files).map((file) => ({ file }));

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const body = files[(await params).file];
  return body ? Response.json(body()) : new Response(null, { status: 404 });
}
