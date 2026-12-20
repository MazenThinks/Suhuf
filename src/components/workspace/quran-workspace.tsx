'use client';

import { PanelLeftClose, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef } from 'react';
import { IconButton } from '@/components/ui/button';
import { SkeletonLines } from '@/components/ui/skeleton';
import { usePathname } from '@/i18n/navigation';
import { cx } from '@/lib/cx';
import { usePreferences } from '@/stores/preferences';
import {
  closeDrawer,
  hidePanel,
  type Panel,
  panelIds,
  usePanelShown,
  useWide,
  useWorkspace,
} from '@/stores/workspace';

// The panel's contents (the Surah list) load after the page, and only where they are shown: never
// on a phone until its drawer opens.
const SurahsPanel = dynamic(() => import('./surahs-panel'), {
  ssr: false,
  loading: () => <PanelLoading />,
});

function PanelLoading() {
  return (
    <div className="p-4">
      <SkeletonLines
        label={useTranslations('States')('loading')}
        widths={['100%', '80%', '90%', '70%']}
      />
    </div>
  );
}

/** The Surah a URL opens the Mushaf at: /quran/36/ is 36; /quran/ (the Mushaf from page 1) none. */
function surahOf(pathname: string): number | null {
  const match = /^\/quran\/(\d{1,3})(?:\/|$)/.exec(pathname);
  return match ? Number(match[1]) : null;
}

/** The Mushaf's routes, as opposed to the Surah index (/quran/surahs/). */
const isMushaf = (pathname: string) => /^\/quran(?:\/\d{1,3})?\/?$/.test(pathname);

/**
 * The Quran workspace (spec §4.2, design system §5): the Surahs column and the page. In the /quran
 * layout, so it stays mounted while the reader moves between Surahs (the column keeps its place).
 * On wide screens the column sits beside the text, collapsible (saved, and applied before the
 * first paint: globals.css); below that it is a drawer. It follows the reader's place in the Mushaf
 * (the Surah being read). The Surah index has no Surahs column: the page itself is the list of
 * Surahs. Who recites is chosen in the player bar (ReciterPicker; the owner's ninth pass,
 * 2026-12-20, in place of a Reciters column).
 */
export function QuranWorkspace({ children }: { children: ReactNode }) {
  const t = useTranslations('Workspace');
  const pathname = usePathname();
  const route = surahOf(pathname);
  const mushaf = isMushaf(pathname);
  const place = useWorkspace((s) => s.place);
  // The Surah being read; on the index, none.
  const surah = mushaf ? (place?.surah ?? route ?? 1) : null;
  const wide = useWide();
  const hydrated = usePreferences((s) => s.hydrated);
  const surahsShown = usePanelShown('surahs');
  const drawer = useWorkspace((s) => s.drawer);

  // A drawer closes when the reader moves to another page of the site (another Surah's route, the
  // index), by a link or by the browser's back button, and when the window becomes wide. Not on the
  // first render: a drawer opened by a press right after the page loaded must stay open.
  const shownFor = useRef(pathname);
  useEffect(() => {
    if (shownFor.current === pathname) return;
    shownFor.current = pathname;
    closeDrawer();
  }, [pathname]);
  useEffect(() => {
    if (wide) closeDrawer();
  }, [wide]);

  return (
    // Full width at every size, the column against the window's edge. In the Mushaf the two outer
    // tracks are equal and always there (2026-12-18), so the text stays centered in the window and
    // never moves when the column opens or closes; from 1440px the column fits in the first.
    <div className={cx('w-full', mushaf && 'xl:grid xl:grid-cols-[23rem_minmax(0,1fr)_23rem]')}>
      {surah !== null && (
        <Column panel="surahs" title={t('surahsTitle')} hideLabel={t('hideSurahs')}>
          {wide && hydrated && surahsShown && <SurahsPanel current={surah} />}
        </Column>
      )}
      <div className="min-w-0 xl:col-start-2 xl:row-start-1">{children}</div>

      {!wide && drawer && surah !== null && (
        <Drawer key={drawer} panel={drawer} title={t('surahsTitle')} closeLabel={t('close')}>
          <SurahsPanel current={surah} inDrawer />
        </Drawer>
      )}
    </div>
  );
}

/** The side column from 1440px; hidden below that, and when collapsed (globals.css). */
function Column({
  panel,
  title,
  hideLabel,
  children,
}: {
  panel: Panel;
  title: string;
  hideLabel: string;
  children: ReactNode;
}) {
  return (
    <aside
      id={panelIds[panel]}
      aria-labelledby={`${panelIds[panel]}-title`}
      className={cx(
        // Docked to the window's edge, below the pinned header, down to the bottom: the floating
        // player, centered and at most 640px wide, never reaches the outer tracks.
        'workspace-column follows-header hidden border-rule bg-paper xl:sticky xl:top-(--header-shown) xl:row-start-1 xl:flex xl:h-[calc(100dvh-var(--header-shown))] xl:flex-col',
        // 320px: room for the controls and names (2026-12-18).
        'xl:col-start-1 xl:w-80 xl:justify-self-start xl:border-e',
      )}
      data-panel={panel}
    >
      <div className="flex items-center justify-between gap-2 border-b border-rule ps-4 pe-2 py-1.5">
        <h2 id={`${panelIds[panel]}-title`} className="font-semibold">
          {title}
        </h2>
        <IconButton
          size="sm"
          label={hideLabel}
          aria-controls={panelIds[panel]}
          aria-expanded="true"
          onClick={() => hidePanel(panel)}
          icon={
            <PanelLeftClose
              aria-hidden="true"
              strokeWidth={1.5}
              className="size-5 rtl:-scale-x-100"
            />
          }
        />
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </aside>
  );
}

/**
 * The side panel as a drawer on narrow screens: a native modal <dialog> along the start edge. Focus stays inside; Escape, the close button or a press outside close
 * it, and focus returns to the button that opened it. It slides in unless motion is reduced.
 */
function Drawer({
  panel,
  title,
  closeLabel,
  children,
}: {
  panel: Panel;
  title: string;
  closeLabel: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes the dialog natively; a press on the backdrop is the pointer's way out.
    <dialog
      ref={ref}
      id={`${panelIds[panel]}-drawer`}
      aria-labelledby={`${panelIds[panel]}-drawer-title`}
      onClose={closeDrawer}
      onClick={(event) => {
        // A press on the backdrop lands on the <dialog> itself.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className={cx(
        'workspace-drawer fixed inset-y-0 m-0 h-dvh max-h-dvh w-[min(23rem,calc(100vw-3rem))] max-w-none border-rule bg-paper p-0 text-ink shadow-float backdrop:bg-ink/25',
        'start-0 end-auto border-e',
      )}
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-2 border-b border-rule ps-4 pe-2 py-1.5">
          <h2 id={`${panelIds[panel]}-drawer-title`} className="font-semibold">
            {title}
          </h2>
          <IconButton
            size="sm"
            label={closeLabel}
            onClick={() => ref.current?.close()}
            icon={<X aria-hidden="true" strokeWidth={1.5} className="size-5" />}
          />
        </div>
        <div className="min-h-0 flex-1">{children}</div>
      </div>
    </dialog>
  );
}
