'use client';

import { AudioLines, BookOpen, House, Library, ScrollText, TvMinimalPlay } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, usePathname } from '@/i18n/navigation';

type Tab = { href: string; label: string; icon: ReactNode; mark?: ReactNode };

/**
 * The phone's section bar (design system §4, Navigation): fixed along the bottom below 640px, where
 * the header keeps only the wordmark and settings: Home, Quran, Hadith, Reciters, Dawah and My
 * Library, under names short enough for six across 320px. Its height is --tabbar-room, and
 * --tabbar-height is what shows of it: none while it steps aside for a page being read
 * (globals.css). The player docks on it.
 */
export function TabBar({
  label,
  home,
  quran,
  hadith,
  reciters,
  dawah,
  library,
  dawahNew,
}: Record<'label' | 'home' | 'quran' | 'hadith' | 'reciters' | 'dawah' | 'library', string> & {
  /** The mark for new videos. */
  dawahNew: ReactNode;
}) {
  const pathname = usePathname();
  const icon = 'size-6';
  const tabs: Tab[] = [
    {
      href: '/',
      label: home,
      icon: <House aria-hidden="true" strokeWidth={1.5} className={icon} />,
    },
    {
      href: '/quran',
      label: quran,
      icon: <BookOpen aria-hidden="true" strokeWidth={1.5} className={icon} />,
    },
    {
      href: '/hadith',
      label: hadith,
      icon: <ScrollText aria-hidden="true" strokeWidth={1.5} className={icon} />,
    },
    {
      href: '/reciters',
      label: reciters,
      icon: <AudioLines aria-hidden="true" strokeWidth={1.5} className={icon} />,
    },
    {
      href: '/dawah',
      label: dawah,
      icon: <TvMinimalPlay aria-hidden="true" strokeWidth={1.5} className={icon} />,
      mark: dawahNew,
    },
    {
      href: '/library',
      label: library,
      icon: <Library aria-hidden="true" strokeWidth={1.5} className={icon} />,
    },
  ];
  const isCurrent = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      {/* Room at the end of the page, so the bar never hides the footer. */}
      <div aria-hidden="true" className="h-(--tabbar-room) sm:hidden" />
      <nav
        aria-label={label}
        data-steps-aside
        className="fixed inset-x-0 bottom-0 z-40 h-(--tabbar-room) border-t border-rule bg-paper-raised pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        <ul className="mx-auto flex h-full max-w-content">
          {tabs.map((tab) => (
            <li key={tab.href} className="min-w-0 flex-1">
              <Link
                href={tab.href}
                aria-current={isCurrent(tab.href) ? 'page' : undefined}
                className="flex h-full flex-col items-center justify-center gap-0.5 text-xs font-semibold text-ink-muted aria-[current=page]:text-accent"
              >
                <span className="relative">
                  {tab.icon}
                  {tab.mark}
                </span>
                {tab.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
