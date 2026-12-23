import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Avatar } from '@/components/dawah/avatar';
import { FollowButton } from '@/components/dawah/follow-button';
import { KeepUp } from '@/components/dawah/keep-up';
import { BackLink } from '@/components/dawah/links';
import { Profile, ProfileFacts } from '@/components/dawah/profile';
import { requireLocale } from '@/i18n/locale';
import { getDawah, liveOf, profileOf } from '@/lib/dawah/data';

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
      <header className="star-ground star-ground-end relative mt-4 overflow-hidden rounded-sheet border border-rule bg-paper-raised">
        {/*
         * On a phone the numbers have a line of their own, under the name and the button; on the
         * narrowest (under 384px) the button comes last, so that no name is broken for it.
         */}
        <div className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 p-4 sm:gap-x-5 sm:px-6">
          <div className="row-span-2 max-[24rem]:row-span-3 max-[24rem]:self-start">
            <Avatar id={scholar.id} name={name} size="lg" />
          </div>
          <h1 className="text-xl font-semibold wrap-break-word max-[24rem]:col-span-2 sm:self-end md:text-2xl">
            {name}
          </h1>
          <div className="max-[24rem]:order-last max-[24rem]:col-span-2 max-[24rem]:mt-2 sm:row-span-2">
            <FollowButton ids={[scholar.id]} name={name} channels={front.all} look="primary" />
          </div>
          <div className="max-sm:col-span-2 sm:self-start">
            <ProfileFacts front={front} />
          </div>
        </div>
      </header>
      {bio && <p className="mt-5 max-w-reading">{bio}</p>}

      <Profile front={front} />

      <KeepUp feed={feed} checked={scholar.checked} live={liveOf() !== null} />
    </main>
  );
}
