import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { LanguageSwitch } from './language-switch';
import { NavLink } from './nav-link';
import { ThemeToggle } from './theme-toggle';
import { Wordmark } from './wordmark';

/**
 * The site's header (design system §4, Navigation): pinned to the top of the window on every page,
 * so the sections and the settings are one press away however far the reader has
 * scrolled. Its height is --header-height (globals.css): the reader's toolbar and the workspace's
 * columns stick below it, and in-page jumps stop clear of it. The volume is in the player bar
 * (owner, 2026-12-18), not here.
 */
export async function SiteHeader() {
  const t = await getTranslations('Header');
  const brand = await getTranslations('Brand');

  return (
    <header className="sticky top-0 z-30 h-(--header-height) border-b border-rule bg-paper">
      <div className="flex h-full items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-2 sm:gap-6">
          <Link href="/" className="rounded-control">
            <Wordmark arabic={brand('arabic')} latin={brand('latin')} />
            <span className="sr-only">{t('home')}</span>
          </Link>
          <nav aria-label={t('nav')} className="hidden items-center sm:flex">
            <NavLink href="/quran">{t('quran')}</NavLink>
            <NavLink href="/reciters">{t('reciters')}</NavLink>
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
