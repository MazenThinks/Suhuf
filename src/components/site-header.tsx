import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { NewMark } from './dawah/new-mark';
import { HeaderOnScroll } from './header-on-scroll';
import { LanguageSwitch } from './language-switch';
import { NavLink } from './nav-link';
import { ThemeToggle } from './theme-toggle';
import { Wordmark } from './wordmark';

/**
 * The site's header (design system §4, Navigation): at the top of the window on every page. It
 * steps aside while the reader scrolls down and comes back as soon as they scroll up (the owner's
 * eleventh pass; HeaderOnScroll), so the sections and the settings stay one short gesture away
 * without a second bar stacked over the reader's toolbar. Its height is --header-height
 * (globals.css); what sticks below it (the reader's toolbar, the workspace's columns) follows
 * --header-shown, and in-page jumps stop clear of it. The volume is in the player bar (owner,
 * 2026-12-18), not here. `latest`: the newest Dawah video when the site was built, for the mark.
 */
export async function SiteHeader({ latest }: { latest: string }) {
  const t = await getTranslations('Header');
  const brand = await getTranslations('Brand');

  return (
    <header className="site-header sticky top-0 z-30 h-(--header-height) border-b border-rule bg-paper">
      <HeaderOnScroll />
      <div className="flex h-full items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-2 sm:gap-6">
          <Link href="/" className="rounded-control">
            <Wordmark arabic={brand('arabic')} latin={brand('latin')} />
            <span className="sr-only">{t('home')}</span>
          </Link>
          <nav aria-label={t('nav')} className="hidden items-center sm:flex">
            <NavLink href="/quran">{t('quran')}</NavLink>
            <NavLink href="/hadith">{t('hadith')}</NavLink>
            <NavLink href="/reciters">{t('reciters')}</NavLink>
            <NavLink href="/dawah">
              <span className="relative">
                {t('dawah')}
                <NewMark
                  latest={latest}
                  label={t('dawahNew')}
                  className="absolute -end-2 -top-0.5"
                />
              </span>
            </NavLink>
            <NavLink href="/library">{t('library')}</NavLink>
          </nav>
        </div>
        <div className="flex items-center gap-1">
          <LanguageSwitch />
          <ThemeToggle label={t('darkTheme')} />
        </div>
      </div>
    </header>
  );
}
