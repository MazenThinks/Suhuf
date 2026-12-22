'use client';

import { AudioLines, BookOpen, House, Library, ScrollText } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, usePathname } from '@/i18n/navigation';

type Tab = { href: string; label: string; icon: ReactNode };

/**
 * The phone's section bar (design system §4, Navigation): fixed along the bottom below 640px, where
 * the header keeps only the wordmark and settings. Sections join as they are built: Home, Quran,
 * Hadith, Reciters and My Library so far. Its height is --tabbar-height (globals.css); the player bar docks above it.
 */
export function TabBar({ label, home, quran, hadith, reciters, library }: Record<string, string>) {
  const pathname = usePathname();
  const icon = 'size-6';
  const tabs: Tab[] = [
    {
      href: '/',
      label: home ?? '',
      icon: <House aria-hidden="true" strokeWidth={1.5} className={icon} />,
    },
    {
      href: '/quran',
      label: quran ?? '',
      icon: <BookOpen aria-hidden="true" strokeWidth={1.5} className={icon} />,
    },
    {
      href: '/hadith',
      label: hadith ?? '',
      icon: <ScrollText aria-hidden="true" strokeWidth={1.5} className={icon} />,
    },
    {
      href: '/reciters',
      label: reciters ?? '',
      icon: <AudioLines aria-hidden="true" strokeWidth={1.5} className={icon} />,
    },
    {
      href: '/library',
      label: library ?? '',
      icon: <Library aria-hidden="true" strokeWidth={1.5} className={icon} />,
    },
  ];
  const isCurrent = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      {/* Room at the end of the page, so the bar never hides the footer. */}
      <div aria-hidden="true" className="h-(--tabbar-height) sm:hidden" />
      <nav
        aria-label={label}
        className="fixed inset-x-0 bottom-0 z-40 h-(--tabbar-height) border-t border-rule bg-paper-raised pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        <ul className="mx-auto flex h-full max-w-content">
          {tabs.map((tab) => (
            <li key={tab.href} className="flex-1">
              <Link
                href={tab.href}
                aria-current={isCurrent(tab.href) ? 'page' : undefined}
                className="flex h-full flex-col items-center justify-center gap-0.5 text-xs font-semibold text-ink-muted aria-[current=page]:text-accent"
              >
                {tab.icon}
                {tab.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
