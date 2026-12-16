'use client';

import type { ReactNode } from 'react';
import { Link, usePathname } from '@/i18n/navigation';

/** A header link marked as the current section (aria-current) on its pages. */
export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const pathname = usePathname();
  const current = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      className="inline-flex h-10 items-center whitespace-nowrap rounded-control px-2 text-sm sm:px-3 font-semibold text-ink-muted transition-colors duration-150 hover:bg-paper-sunken hover:text-ink aria-[current=page]:text-accent"
    >
      {children}
    </Link>
  );
}
