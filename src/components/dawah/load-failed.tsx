import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';

export function LoadFailed({ retry }: { retry: () => void }) {
  const t = useTranslations('Dawah');
  return (
    <Notice
      kind="error"
      action={
        <Button size="sm" onClick={retry}>
          {t('retry')}
        </Button>
      }
    >
      {t('loadFailed')}
    </Notice>
  );
}
