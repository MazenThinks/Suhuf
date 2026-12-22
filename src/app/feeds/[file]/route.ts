import { getTranslations } from 'next-intl/server';
import { getDawah } from '@/lib/dawah/data';
import { dawahFeed } from '@/lib/dawah/feed';

/** /feeds/dawah.xml, and /feeds/dawah-{scholar}.xml for each scholar: static files (Atom). */
export const dynamic = 'force-static';
export const dynamicParams = false;

export const generateStaticParams = () => [
  { file: 'dawah.xml' },
  ...getDawah().scholars.map(({ id }) => ({ file: `dawah-${id}.xml` })),
];

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const id = /^dawah-(.+)\.xml$/.exec((await params).file)?.[1] ?? null;
  const scholar = getDawah().scholars.find((s) => s.id === id);
  const t = await getTranslations({ locale: 'ar', namespace: 'Dawah' });
  return new Response(
    dawahFeed(
      getDawah(),
      id,
      scholar ? t('feedTitleScholar', { name: scholar.name.ar }) : t('feedTitle'),
    ),
    { headers: { 'content-type': 'application/atom+xml; charset=utf-8' } },
  );
}
