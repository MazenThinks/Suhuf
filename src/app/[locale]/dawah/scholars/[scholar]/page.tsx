import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ChannelLinks, Follow } from '@/components/dawah/follow';
import { ListCards } from '@/components/dawah/list-card';
import { VideoRow } from '@/components/dawah/video-row';
import { BackLink } from '@/components/dawah/watch';
import { Monogram } from '@/components/ui/monogram';
import { requireLocale } from '@/i18n/locale';
import { Link } from '@/i18n/navigation';
import { getDawah } from '@/lib/dawah/data';
import { hubHref, LIST_KINDS, listEntry, listsByVideo, videoEntry } from '@/lib/dawah/model';
import { formatNumber } from '@/lib/format';

type Params = Promise<{ locale: string; scholar: string }>;

export const dynamicParams = false;

export const generateStaticParams = () => getDawah().scholars.map(({ id }) => ({ scholar: id }));

const ROWS = 12;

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
  const catalog = getDawah();
  const name = scholar.name[locale];
  const bio = scholar.bio[locale];
  const byVideo = listsByVideo(catalog);
  const theirs = catalog.videos.flatMap((video, at) =>
    video.scholars.includes(scholar.id) ? [at] : [],
  );
  const groups = LIST_KINDS.map((kind) => ({
    kind,
    lists: catalog.lists.filter((l) => l.kind === kind && l.scholars.includes(scholar.id)),
  })).filter((group) => group.lists.length > 0);
  const titles = {
    'book-explanation': t('book-explanations'),
    podcast: t('podcasts'),
    playlist: t('playlists'),
  };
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
      <header className="mt-6 flex items-center gap-4">
        <Monogram name={name} size="lg" />
        <div className="min-w-0">
          <h1 className="text-xl font-semibold wrap-break-word md:text-2xl">{name}</h1>
          <p className="flex flex-wrap gap-x-3 text-ink-muted">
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
          </p>
        </div>
      </header>
      {scholar.partial && scholar.videos > 0 && (
        <p className="mt-4 max-w-reading text-sm text-ink-muted">{t('partial')}</p>
      )}
      {bio && <p className="mt-4 max-w-reading">{bio}</p>}
      <div className="mt-4">
        <ChannelLinks channels={scholar.channels} />
      </div>

      {theirs.length > 0 && (
        <section aria-labelledby="scholar-videos" className="mt-10">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="scholar-videos" className="text-lg font-semibold">
              {t('scholarVideos')}
            </h2>
            {theirs.length > ROWS && (
              <Link
                href={hubHref('', { scholar: scholar.id, type: null })}
                className="touch-area text-sm text-accent underline underline-offset-4"
              >
                {t('allFrom', { name })}
              </Link>
            )}
          </div>
          <ul className="mt-3 border-t border-rule">
            {theirs
              .slice(0, ROWS)
              .flatMap((at) =>
                videoEntry(catalog, byVideo, at).map((video) => (
                  <VideoRow key={video.id} video={video} scholars={catalog.scholars} />
                )),
              )}
          </ul>
        </section>
      )}

      {groups.map(({ kind, lists }) => (
        <section key={kind} aria-labelledby={`scholar-${kind}`} className="mt-10">
          <h2 id={`scholar-${kind}`} className="text-lg font-semibold">
            {titles[kind]}
          </h2>
          <ListCards
            lists={lists.map((list) => listEntry(catalog, list))}
            scholars={catalog.scholars}
          />
        </section>
      ))}

      <Follow feed={feed} channels={scholar.channels} checked={scholar.checked} />
    </main>
  );
}
