import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { FollowButton } from '@/components/dawah/follow-button';
import { KeepUp } from '@/components/dawah/keep-up';
import { BackLink } from '@/components/dawah/links';
import { Profile } from '@/components/dawah/profile';
import { Day } from '@/components/dawah/video-row';
import { Monogram } from '@/components/ui/monogram';
import { requireLocale } from '@/i18n/locale';
import { getDawah, profileOf } from '@/lib/dawah/data';
import { formatNumber } from '@/lib/format';

type Params = Promise<{ locale: string; scholar: string }>;

export const dynamicParams = false;

export const generateStaticParams = () => getDawah().scholars.map(({ id }) => ({ scholar: id }));

function scholarFromParam(param: string) {
  const scholar = getDawah().scholars.find((s) => s.id === param);
  if (!scholar) notFound();
  return scholar;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale: raw, scholar: param } = await params;
  const locale = requireLocale(raw);
  const scholar = scholarFromParam(param);
  const t = await getTranslations({ locale, namespace: 'Dawah' });
  const name = scholar.name[locale];
  return { title: name, description: t('metaScholarDescription', { name }) };
}

/** A scholar's page: every channel of theirs together, and the shows they host with others. */
export default async function ScholarPage({ params }: { params: Params }) {
  const { locale: raw, scholar: param } = await params;
  const locale = requireLocale(raw);
  setRequestLocale(locale);
  const t = await getTranslations('Dawah');
  const scholar = scholarFromParam(param);
  const front = profileOf(getDawah(), scholar.id);
  if (!front) notFound();
  const name = scholar.name[locale];
  const bio = scholar.bio[locale];
  const feed = `/feeds/dawah-${scholar.id}.xml`;

  return (
    <main id="main" className="mx-auto max-w-content px-4 py-8 sm:px-6 md:py-10">
      <link
        rel="alternate"
        type="application/atom+xml"
        href={feed}
        title={t('feedTitleScholar', { name: scholar.name.ar })}
      />
      <BackLink href="/dawah">{t('backToHub')}</BackLink>
      <header className="star-ground star-ground-end relative mt-5 overflow-hidden rounded-sheet border border-rule bg-paper-raised">
        <div className="relative flex flex-wrap items-center gap-x-5 gap-y-4 p-4 sm:p-6">
          <Monogram name={name} size="lg" />
          <div className="min-w-0 flex-1 basis-48">
            <h1 className="text-xl font-semibold wrap-break-word md:text-2xl">{name}</h1>
            <p className="dotted-list mt-0.5 flex flex-wrap text-ink-muted">
              <span>
                {t('videosCount', {
                  count: scholar.videos,
                  formatted: formatNumber(scholar.videos, locale),
                })}
              </span>
              {scholar.lists > 0 && (
                <span>
                  {t('listsCount', {
                    count: scholar.lists,
                    formatted: formatNumber(scholar.lists, locale),
                  })}
                </span>
              )}
              {front.latest && (
                <span>{t.rich('lastVideo', { date: () => <Day day={front.latest ?? ''} /> })}</span>
              )}
            </p>
          </div>
          <FollowButton ids={[scholar.id]} name={name} channels={front.all} primary />
        </div>
      </header>
      {bio && <p className="mt-5 max-w-reading">{bio}</p>}
      {scholar.partial && scholar.videos > 0 && (
        <p className="mt-4 max-w-reading text-sm text-ink-muted">{t('partial')}</p>
      )}

      <Profile front={front} />

      <KeepUp feed={feed} checked={scholar.checked} />
    </main>
  );
}
