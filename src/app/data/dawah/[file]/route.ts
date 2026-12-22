import { getDawah, updatesOf } from '@/lib/dawah/data';
import { packCatalog } from '@/lib/dawah/model';

/**
 * The Dawah section's data, as static files: /data/dawah/catalog.json (everything, for the search
 * and the watch page) and /data/dawah/updates.json (the newest arrivals, small).
 */
export const dynamic = 'force-static';
export const dynamicParams = false;

export const generateStaticParams = () => [{ file: 'catalog.json' }, { file: 'updates.json' }];

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  return Response.json(
    (await params).file === 'catalog.json' ? packCatalog(getDawah()) : updatesOf(getDawah()),
  );
}
