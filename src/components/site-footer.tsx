import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

export async function SiteFooter() {
  const t = await getTranslations('Footer');

  return (
    <footer className="border-t border-rule">
      <div className="mx-auto flex max-w-content flex-col gap-2 px-4 py-6 text-sm text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>{t('nonCommercial')}</p>
        <Link
          href="/about"
          className="touch-area self-start text-accent underline underline-offset-4"
        >
          {t('about')}
        </Link>
      </div>
    </footer>
  );
}
