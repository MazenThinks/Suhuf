'use client';

import { ListOrdered, PanelLeftClose, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import {
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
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
  togglePanel,
  useEdge,
  usePanelShown,
  useSpread,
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
 * The Quran workspace (spec §4.2, design system §5): the Surahs and the page. In the /quran layout,
 * so it stays mounted while the reader moves between Surahs (the panel keeps its place). From
 * 900px the Surahs float along the window's start edge (SurahsDock; the owner's thirteenth pass);
 * below that they open as a drawer from the reader's toolbar. The panel follows the reader's place
 * in the Mushaf (the Surah being read). The Surah index has no Surahs panel: the page itself is the
 * list of Surahs. Who recites is chosen in the player bar (ReciterPicker; the owner's ninth pass,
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
  const edge = useEdge();
  const drawer = useWorkspace((s) => s.drawer);

  // A drawer closes when the reader moves to another page of the site (another Surah's route, the
  // index), by a link or by the browser's back button, and when the window grows to where the
  // Surahs float along its edge. Not on the first render: a drawer opened by a press right after
  // the page loaded must stay open.
  const shownFor = useRef(pathname);
  useEffect(() => {
    if (shownFor.current === pathname) return;
    shownFor.current = pathname;
    closeDrawer();
  }, [pathname]);
  useEffect(() => {
    if (edge) closeDrawer();
  }, [edge]);

  return (
    // Full width at every size. In the Mushaf from 1440px the two outer tracks are equal and always
    // there (2026-12-18), so the text stays centered in the window and never moves when the Surahs
    // open or close; the panel, kept open, stands in the first.
    <div
      data-workspace
      // Nothing is wider than the window (globals.css, the reader's page stays where it is put).
      className={cx(
        'w-full overflow-x-clip',
        mushaf && 'xl:grid xl:grid-cols-[23rem_minmax(0,1fr)_23rem]',
      )}
    >
      {surah !== null && (
        <SurahsDock surah={surah} title={t('surahsTitle')} hideLabel={t('hideSurahs')} />
      )}
      <div className="min-w-0 xl:col-start-2 xl:row-start-1">{children}</div>

      {!edge && drawer && surah !== null && (
        <Drawer key={drawer} panel={drawer} title={t('surahsTitle')} closeLabel={t('close')}>
          <SurahsPanel current={surah} inDrawer />
        </Drawer>
      )}
    </div>
  );
}

/** A pointer passing over the edge doesn't open the Surahs; one leaving them for a moment doesn't close them (as the player bar). */
const HOVER_OPEN_MS = 120;
const HOVER_CLOSE_MS = 400;

/**
 * The Surahs along the window's start edge, from 900px (the owner's thirteenth pass; design system
 * §5): a handle at the edge (the left one in English, the right in Arabic), with the panel folded
 * behind it. They open the way the player bar does at the other edge: while a mouse rests on the
 * handle or the panel, while keyboard focus (or a field being typed in) is inside, or once the
 * handle is pressed (a tap on a touch screen), the panel sliding out with the handle on its outer
 * edge. Pressed again, Escape or a press elsewhere folds them; folded, the panel is inert and
 * hidden. From 1440px a press keeps the panel open in its own column beside the text (saved, and
 * applied before the first paint: globals.css), where only the handle or its Hide button folds it;
 * between 900 and 1440px it floats over the page's edge until folded. Below 900px it is not shown:
 * the reader's toolbar has the Surahs button, which opens the drawer.
 */
function SurahsDock({
  surah,
  title,
  hideLabel,
}: {
  surah: number;
  title: string;
  hideLabel: string;
}) {
  const pathname = usePathname();
  // From 1440px the panel can stand in its column, except beside the two-page spread, which spans
  // the window (the owner's fifteenth pass): there it floats as below 1440px.
  const spread = useSpread();
  const wide = useWide() && !spread;
  const hydrated = usePreferences((s) => s.hydrated);
  const shown = usePanelShown('surahs');
  // Kept open in its column (from 1440px, the saved preference).
  const docked = wide && shown;
  const dockRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  // Escape or a press: folded until the pointer leaves and comes back (WCAG 1.4.13).
  const dismissed = useRef(false);
  const timer = useRef(0);
  const open = docked || pinned || hovered || focused;
  // The panel's contents load the first time it opens, and stay.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (open) setLoaded(true);
  }, [open]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Another page of the site (a Surah picked in it): floating, it folds, as the drawer closes, and
  // stays folded under the pointer until it leaves; the column stays.
  const shownFor = useRef(pathname);
  const foldOnMove = useRef(() => {});
  foldOnMove.current = () => {
    if (!docked) fold();
  };
  useEffect(() => {
    if (shownFor.current === pathname) return;
    shownFor.current = pathname;
    foldOnMove.current();
  }, [pathname]);
  // Opened by a press, a press anywhere else folds it.
  useEffect(() => {
    if (!pinned) return;
    const onPress = (event: globalThis.PointerEvent) => {
      if (!dockRef.current?.contains(event.target as Node)) setPinned(false);
    };
    document.addEventListener('pointerdown', onPress);
    return () => document.removeEventListener('pointerdown', onPress);
  }, [pinned]);

  const hover = (event: PointerEvent, on: boolean) => {
    if (event.pointerType === 'touch') return;
    window.clearTimeout(timer.current);
    if (on) dismissed.current = false;
    timer.current = window.setTimeout(
      () => setHovered(on && !dismissed.current),
      on ? HOVER_OPEN_MS : HOVER_CLOSE_MS,
    );
  };
  const onFocus = (event: FocusEvent) => {
    // Keyboard focus (or a field to type in) holds it open; focus moved inside by a mouse press
    // leaves that to the pointer.
    if (!dismissed.current) setFocused((event.target as Element).matches(':focus-visible, input'));
  };
  const onBlur = (event: FocusEvent) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setFocused(false);
    dismissed.current = false;
  };
  const fold = () => {
    dismissed.current = true;
    window.clearTimeout(timer.current);
    setPinned(false);
    setHovered(false);
    setFocused(false);
    if (docked) hidePanel('surahs');
    // Focus inside what folds away would be lost: it goes back to the handle.
    if (panelRef.current?.contains(document.activeElement)) handleRef.current?.focus();
  };
  const press = () => {
    if (wide) {
      // From 1440px a press keeps it in its column (saved), or folds it.
      if (docked) return fold();
      dismissed.current = false;
      return togglePanel('surahs');
    }
    if (pinned) return fold();
    dismissed.current = false;
    setPinned(true);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || !open || docked) return;
    event.stopPropagation();
    fold();
  };
  // Opened by a resting pointer or a press, with focus elsewhere, Escape still folds it (WCAG
  // 1.4.13). Escape inside the dock stops at onKeyDown.
  const foldRef = useRef(fold);
  foldRef.current = fold;
  const floating = open && !docked;
  useEffect(() => {
    if (!floating) return;
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !document.querySelector('dialog[open]')
      )
        foldRef.current();
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [floating]);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: these only follow where the pointer and focus are (as :hover and :focus-within would); the handle and the panel's own controls are the interactive parts.
    <div
      ref={dockRef}
      data-open={open ? '' : undefined}
      onPointerEnter={(event) => hover(event, true)}
      onPointerLeave={(event) => hover(event, false)}
      onFocus={onFocus}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      className={cx(
        // Slides out from the start edge (globals.css), below the pinned header, down to the
        // bottom; from 1440px it stands in the workspace's first column.
        'workspace-dock follows-header z-30 hidden w-80 md:block',
        'fixed start-0 top-(--header-shown) bottom-0',
        !spread &&
          'xl:sticky xl:bottom-auto xl:col-start-1 xl:row-start-1 xl:h-[calc(100dvh-var(--header-shown))] xl:self-start',
      )}
    >
      {/* The handle: first for the keyboard, drawn on the panel's outer edge. */}
      <button
        ref={handleRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelIds.surahs}
        onClick={press}
        className={cx(
          'absolute start-full top-1/2 grid h-14 w-9 -translate-y-1/2 place-items-center rounded-e-xl border border-s-0 border-rule bg-paper-raised/95 text-ink-muted backdrop-blur-sm',
          'transition-colors duration-150 hover:text-ink aria-expanded:text-accent',
          !docked && 'shadow-float',
        )}
      >
        <ListOrdered aria-hidden="true" strokeWidth={1.5} className="size-5 shrink-0" />
        <span className="sr-only">{title}</span>
      </button>
      <aside
        ref={panelRef}
        id={panelIds.surahs}
        aria-labelledby={`${panelIds.surahs}-title`}
        data-panel="surahs"
        inert={!open}
        className={cx(
          'flex h-full flex-col border-e border-rule bg-paper',
          floating && 'shadow-float',
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-rule ps-4 pe-2 py-1.5">
          <h2 id={`${panelIds.surahs}-title`} className="font-semibold">
            {title}
          </h2>
          <IconButton
            size="sm"
            label={hideLabel}
            onClick={fold}
            icon={
              <PanelLeftClose
                aria-hidden="true"
                strokeWidth={1.5}
                className="size-5 rtl:-scale-x-100"
              />
            }
          />
        </div>
        <div className="min-h-0 flex-1">
          {hydrated && loaded ? <SurahsPanel current={surah} /> : <PanelLoading />}
        </div>
      </aside>
    </div>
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
        'workspace-drawer fixed inset-y-0 m-0 h-dvh max-h-dvh w-[min(23rem,calc(100vw-2rem))] max-w-none border-rule bg-paper p-0 text-ink shadow-float backdrop:bg-ink/25',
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
