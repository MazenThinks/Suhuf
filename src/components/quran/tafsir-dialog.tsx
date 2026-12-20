'use client';

import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef } from 'react';
import { AyahText } from '@/components/quran/ayah-text';
import { Button, IconButton } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SkeletonLines } from '@/components/ui/skeleton';
import { fetchSurahEdition } from '@/lib/alquran';
import { ayahCountOf } from '@/lib/divisions';
import { formatNumber, mushafNumber } from '@/lib/format';
import { tafsirEdition } from '@/lib/translations';
import { queryClient } from './query-client';

/**
 * Tafsir al-Muyassar for one Ayah (spec §4.2), in a modal dialog: the Ayah, then the Tafsir in
 * Arabic, then its credit. Fetched per Surah from Al-Quran Cloud and shown exactly as received.
 * The native <dialog> traps focus, closes on Escape and returns focus to the Tafsir button.
 */
export default function TafsirDialog(props: TafsirProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <Tafsir {...props} />
    </QueryClientProvider>
  );
}

type TafsirProps = {
  surah: number;
  /** The Ayah's text (without the Bismillah heading on Ayah 1), or null while its page loads. */
  text: string | null;
  /** The Surah's name in the interface language. */
  surahName: string;
  ayah: number;
  onNavigate: (ayah: number) => void;
  onClose: () => void;
};

function Tafsir({ surah, text, surahName, ayah, onNavigate, onClose }: TafsirProps) {
  const t = useTranslations('Tafsir');
  const tq = useTranslations('Quran.focus');
  const tStates = useTranslations('States');
  const locale = useLocale();
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const total = ayahCountOf(surah);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const query = useQuery({
    queryKey: ['edition', tafsirEdition.id, surah],
    queryFn: ({ signal }) => fetchSurahEdition(surah, tafsirEdition.id, total, signal),
  });
  const tafsir = query.data?.[ayah - 1];

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      className="m-auto max-h-[85dvh] w-[min(42.5rem,calc(100vw-2rem))] rounded-sheet border border-rule bg-paper p-0 text-ink shadow-float backdrop:bg-ink/40"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex items-start justify-between gap-3 border-b border-rule px-5 py-3">
          <div>
            <h2 id={`${id}-title`} className="text-lg font-semibold">
              {t('title')}
            </h2>
            <p className="text-sm text-ink-muted">
              {surahName} · {t('ayah', { ayah: formatNumber(ayah, locale) })}
            </p>
          </div>
          <IconButton
            label={t('close')}
            onClick={() => ref.current?.close()}
            icon={<X aria-hidden="true" strokeWidth={1.5} className="size-5" />}
          />
        </header>

        <div className="overflow-y-auto px-5 py-4">
          <p lang="ar" dir="rtl" className="quran-text">
            <AyahText text={text ?? ''} />
            {' '}
            <span aria-hidden="true" className="ayah-end whitespace-nowrap">
              {`۝${mushafNumber(ayah)}`}
            </span>
          </p>

          <div className="mt-4 border-t border-rule pt-4" aria-live="polite">
            <p className="text-sm text-ink-muted">{t('language')}</p>
            {query.isError ? (
              <div className="mt-2">
                <Notice
                  kind="error"
                  action={
                    <Button size="sm" onClick={() => void query.refetch()}>
                      {tStates('retry')}
                    </Button>
                  }
                >
                  {t('error')}
                </Notice>
              </div>
            ) : tafsir === undefined ? (
              <div className="mt-2">
                <SkeletonLines label={t('loading')} />
              </div>
            ) : (
              <p lang="ar" dir="rtl" className="mt-2 text-lg leading-loose">
                {tafsir}
              </p>
            )}
          </div>

          <p className="mt-4 text-sm text-ink-muted">{t('credit')}</p>
        </div>

        <footer className="flex justify-between gap-3 border-t border-rule px-5 py-3">
          <Button size="sm" disabled={ayah <= 1} onClick={() => onNavigate(ayah - 1)}>
            <ChevronLeft aria-hidden="true" strokeWidth={1.5} className="size-5 rtl:rotate-180" />
            {tq('previous')}
          </Button>
          <Button size="sm" disabled={ayah >= total} onClick={() => onNavigate(ayah + 1)}>
            {tq('next')}
            <ChevronRight aria-hidden="true" strokeWidth={1.5} className="size-5 rtl:rotate-180" />
          </Button>
        </footer>
      </div>
    </dialog>
  );
}
