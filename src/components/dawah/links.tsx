import { ArrowLeft, ExternalLink } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';

/** Out to YouTube, in a new tab. */
export function OutLink({ href, children }: { href: string; children: ReactNode }) {
  const t = useTranslations('Dawah');
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="touch-area inline-flex items-center gap-2 text-sm text-accent underline underline-offset-4"
    >
      <span className="min-w-0 wrap-break-word">{children}</span>
      <ExternalLink aria-hidden="true" strokeWidth={1.5} className="size-4 shrink-0" />
      <span className="sr-only">{t('newTab')}</span>
    </a>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="touch-area inline-flex items-center gap-2 text-sm text-accent underline underline-offset-4"
    >
      <ArrowLeft aria-hidden="true" strokeWidth={1.5} className="size-4 shrink-0 rtl:rotate-180" />
      <span className="min-w-0 wrap-break-word">{children}</span>
    </Link>
  );
}
