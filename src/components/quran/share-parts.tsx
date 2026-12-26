'use client';

import { Download, Share2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { CardContent } from '@/lib/share/card';

/** What the share dialog's panels have in common (share-dialog.tsx, share-video.tsx). */

export const icon = 'size-5';
export const fieldClasses =
  'h-9 min-w-16 pointer-coarse:h-11 rounded-control border border-rule bg-paper-raised px-2 text-sm text-ink';

/** A made picture or video, ready to save: its bytes and an address to show it from. */
export type Made = { blob: Blob; url: string };

function save(url: string, name: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
}

/** Whether the system's share sheet takes this file. */
function canShareFile(file: File): boolean {
  try {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export const small = { 'aria-hidden': true, strokeWidth: 1.5, className: 'size-4' } as const;

/** The buttons under what is shared: the leading one, then the rest. */
export function Actions({ children }: { children: ReactNode }) {
  return (
    <div className="sticky -bottom-4 -mx-5 mt-4 -mb-4 flex flex-wrap gap-2 bg-paper px-5 py-3">
      {children}
    </div>
  );
}

export type PanelProps = {
  content: CardContent | null;
  /** The file's name, without its ending. */
  file: string;
  title: string;
  onNote: (note: string) => void;
};

/** A blob and its address, let go when another takes its place. */
export function useMade(): [Made | null, (blob: Blob | null) => void] {
  const [made, setMade] = useState<Made | null>(null);
  const url = made?.url;
  useEffect(() => {
    if (url) return () => URL.revokeObjectURL(url);
  }, [url]);
  return [made, (blob) => setMade(blob && { blob, url: URL.createObjectURL(blob) })];
}

/** Save the file, and give it to the system's share sheet where that takes it. */
export function FileActions({
  made,
  name,
  title,
  onNote,
  children,
}: {
  made: Made | null;
  name: string;
  title: string;
  onNote: (note: string) => void;
  children?: ReactNode;
}) {
  const t = useTranslations('Share');
  const file = made && new File([made.blob], name, { type: made.blob.type });
  return (
    <>
      <Button
        variant="primary"
        disabled={!made}
        onClick={() => {
          if (!made) return;
          save(made.url, name);
          onNote(t('saved', { file: name }));
        }}
      >
        <Download aria-hidden="true" strokeWidth={1.5} className={icon} />
        {t('save')}
      </Button>
      {file && canShareFile(file) && (
        <Button
          onClick={() => {
            navigator.share({ files: [file], title }).catch((error: unknown) => {
              if (!(error instanceof DOMException && error.name === 'AbortError'))
                onNote(t('shareFailed'));
            });
          }}
        >
          <Share2 aria-hidden="true" strokeWidth={1.5} className={icon} />
          {t('shareVia')}
        </Button>
      )}
      {children}
    </>
  );
}

export type FrameProps = { frame: boolean; onFrame: (frame: boolean) => void };

/** Where the picture or the video shows, at its own shape, on a quiet ground. */
export function Stage({ children, busy }: { children: ReactNode; busy: boolean }) {
  return (
    <div
      aria-busy={busy}
      className="flex min-h-48 items-center justify-center rounded-sheet border border-rule bg-paper-sunken p-3"
    >
      {children}
    </div>
  );
}
export const stageMedia = 'max-h-[40dvh] max-w-full shadow-drop';
