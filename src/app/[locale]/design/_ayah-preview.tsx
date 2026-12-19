'use client';

// The /design page's live preview of the three Ayah display modes. The controls on the second row
// stand in for the player until Phase 5: they set the Ayah the player would report, and the page
// says so. No audio plays.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  type AyahDisplayMode,
  AyahDisplaySwitch,
  AyahView,
  type SurahTranslation,
} from '@/components/quran/ayah-view';
import { IconButton } from '@/components/ui/button';
import { formatNumber } from '@/lib/format';
import type { SurahText } from '@/lib/quran';

export type PreviewSurah = {
  text: SurahText;
  /** The Surah's name in the interface language. */
  label: string;
  translation: SurahTranslation | null;
};

/** Al-Fatiha's Ayah 2 is the Ayah being recited when the page opens. */
const START_AYAH = 2;

export function AyahDisplayPreview({ surahs }: { surahs: PreviewSurah[] }) {
  const t = useTranslations('Design');
  const locale = useLocale();
  const [mode, setMode] = useState<AyahDisplayMode>('lines');
  const [selected, setSelected] = useState(0);
  const [playing, setPlaying] = useState(true);
  // The Ayah the stand-in player is at (0: the Bismillah). When it stops, it stays here, and that
  // is the position the one-Ayah mode shows.
  const [ayah, setAyah] = useState(START_AYAH);

  const surah = surahs[selected];
  if (!surah) return null;
  const first = surah.text.bismillah ? 0 : 1;
  const total = surah.text.ayahs.length;
  const step = (delta: number) =>
    setAyah((value) => Math.min(total, Math.max(first, value + delta)));

  const status = !playing
    ? t('notPlaying')
    : ayah === 0
      ? t('recitingBismillah')
      : t('recitingAyah', { number: formatNumber(ayah, locale) });

  return (
    <div>
      <div className="space-y-3 text-ink-muted">
        <p>{t('displayNote')}</p>
        <p className="text-sm">{t('simulatorNote')}</p>
        <label className="inline-flex items-center gap-2 text-sm">
          {t('simulatorSurah')}
          <select
            value={selected}
            onChange={(event) => {
              setSelected(Number(event.target.value));
              setAyah(1);
            }}
            className="h-9 rounded-control border border-rule bg-paper px-2 text-ink"
          >
            {surahs.map((item, index) => (
              <option key={item.text.number} value={index}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Sticks below the site's pinned header, as the reader's toolbar does: at top-0 the header
          would cover the display switch. */}
      <div className="sticky top-(--header-height) z-20 -mx-4 mt-4 border-b border-rule bg-paper px-4 py-2 sm:-mx-6 sm:px-6">
        <div className="flex max-w-reading flex-col gap-2">
          {/* The switch shows its labels by the width of its container, as in the toolbar. */}
          <div className="@container">
            <AyahDisplaySwitch value={mode} onChange={setMode} />
          </div>
          <fieldset className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <legend className="sr-only">{t('simulator')}</legend>
            <label className="inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={playing}
                onChange={(event) => setPlaying(event.target.checked)}
                className="size-4 accent-accent"
              />
              {t('simulatorPlaying')}
            </label>
            <div className="flex items-center gap-1">
              <IconButton
                size="sm"
                label={t('simulatorBack')}
                disabled={!playing || ayah <= first}
                onClick={() => step(-1)}
                icon={
                  <ChevronLeft
                    aria-hidden="true"
                    strokeWidth={1.5}
                    className="size-5 rtl:rotate-180"
                  />
                }
              />
              <output aria-live="polite" className="min-w-28 text-center text-sm">
                {status}
              </output>
              <IconButton
                size="sm"
                label={t('simulatorForward')}
                disabled={!playing || ayah >= total}
                onClick={() => step(1)}
                icon={
                  <ChevronRight
                    aria-hidden="true"
                    strokeWidth={1.5}
                    className="size-5 rtl:rotate-180"
                  />
                }
              />
            </div>
          </fieldset>
        </div>
      </div>

      <div className="mt-6 max-w-reading">
        <AyahView
          mode={mode}
          surah={surah.text}
          translation={surah.translation ?? undefined}
          current={playing ? ayah : null}
          position={Math.max(1, ayah)}
          onNavigate={setAyah}
          actions={['bookmark', 'copy', 'share', 'tafsir']}
        />
      </div>
    </div>
  );
}
