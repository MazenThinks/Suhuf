'use client';

import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { ReciterAvatar } from '@/components/reciters/reciter-avatar';
import { cx } from '@/lib/cx';

/**
 * card: along the end edge, where the window has the room beside the text; stack: the same, as
 * narrow as the margin the reader leaves; pill: along the bottom, below 900px.
 */
export type MiniForm = 'card' | 'stack' | 'pill';

export type Mini = {
  form: MiniForm;
  /** Who recites: their code (for the photo) and name. */
  code: string;
  reciter: string;
  /** "Al-Baqara", for the stack, too narrow for "Surah Al-Baqara". */
  surah: string;
  /** "Ayahs 8–20". */
  range: string;
  /** Why nothing plays, in place of who recites and the range. */
  error?: string;
  /** Its slider: the place in the recitation, or among the Ayahs of the range (AyahSlider). */
  seek: ReactNode;
  /** The card's while it is open, the seconds shown under it (SeekSlider), where it isn't `seek`. */
  exact?: ReactNode;
};

/**
 * What the folded bar shows once a recitation is loaded (the owner's twenty-first pass): the
 * reciter's photo (or monogram), the Surah, who recites, the range, the position to move in, the
 * volume, play/pause and next Surah, all working in place. The names and the photo are the button
 * that opens the full controls (PlayerBar), and hovering or focusing the bar opens them too, except
 * over the sliders, which are used where they are. It stays put while the full controls are open. The
 * card's slider stays with it, the one there is; the narrower forms give way to the controls' wide
 * one, and its room here is kept, so nothing moves.
 */
export function MiniPlayer({
  mini: { form, code, reciter, surah, range, error, seek, exact = seek },
  title,
  label,
  open,
  titleButton,
  volume,
  play,
  next,
}: {
  mini: Mini;
  /** "Surah Al-Baqara" */
  title: string;
  /** Before the names, for screen readers: what the button opens. */
  label: string;
  /** The full controls are open. */
  open: boolean;
  titleButton: ButtonHTMLAttributes<HTMLButtonElement> & { ref: Ref<HTMLButtonElement> };
  /** The volume control for this form. */
  volume: ReactNode;
  play: ReactNode;
  next: ReactNode;
}) {
  const narrow = form === 'stack';
  const names = (
    <>
      <span className="sr-only">{label}: </span>
      <span
        className={cx(
          'block font-semibold quiet:text-ink-muted',
          narrow ? 'line-clamp-2 text-xs' : 'truncate text-sm leading-5',
        )}
      >
        {narrow ? (
          <>
            <span className="sr-only">{title}</span>
            <span aria-hidden="true">{surah}</span>
          </>
        ) : (
          title
        )}
      </span>{' '}
      {error && form === 'pill' ? (
        <span className="block truncate text-xs text-danger">{error}</span>
      ) : form === 'pill' ? (
        // A long name is cut before the range is.
        <span className="flex text-xs text-ink-muted">
          <span className="truncate">{reciter}</span>
          {/* Open on a small phone, next Surah takes its room: the range is in the controls above. */}
          <span className={cx('shrink-0 whitespace-pre', open && 'max-[26rem]:sr-only')}>
            {' '}
            · {range}
          </span>
        </span>
      ) : (
        <>
          <span
            className={cx(
              'block text-xs',
              error ? 'text-danger' : 'text-ink-muted',
              narrow ? 'mt-0.5 line-clamp-2' : 'truncate',
            )}
          >
            {error ?? reciter}
          </span>{' '}
          {!error && (
            <span className={cx('block text-xs text-ink-muted', narrow ? 'mt-0.5' : 'truncate')}>
              {/* The numbers stay on one line. */}
              {narrow ? range.replace('–', '\u2060–\u2060') : range}
            </span>
          )}
        </>
      )}
    </>
  );
  const card = form === 'card';
  const slider = (
    <div data-mini-slider className={cx(open && !card && 'invisible')}>
      {open && card ? exact : seek}
    </div>
  );
  if (form === 'pill') {
    return (
      <>
        <ReciterAvatar code={code} name={reciter} size="sm" />
        <div className="min-w-0 flex-1">
          {/* A press on the photo reaches the button: this lies over it, as tall as the row. */}
          <button
            {...titleButton}
            type="button"
            className="block w-full rounded-control text-start before:absolute before:inset-y-0 before:start-0 before:w-14"
          >
            {names}
          </button>
          <div className="-mx-1.5 -my-0.5 pointer-coarse:-my-1.5">{slider}</div>
        </div>
        <div dir="ltr" className="flex shrink-0 items-center gap-0.5">
          {volume}
          {play}
          <div className={cx(!open && 'max-[26rem]:hidden')}>{next}</div>
        </div>
      </>
    );
  }
  return (
    <>
      <button
        {...titleButton}
        type="button"
        className={cx(
          'flex w-full items-center rounded-control',
          narrow ? 'flex-col gap-1 text-center wrap-anywhere' : 'gap-2.5 text-start',
        )}
      >
        <ReciterAvatar code={code} name={reciter} size="md" />
        <span className={cx('block', narrow ? 'w-full' : 'min-w-0 flex-1')}>{names}</span>
      </button>
      <div className="w-full">{slider}</div>
      <div
        dir="ltr"
        className={cx(
          'flex items-center',
          narrow ? 'flex-col-reverse gap-1' : 'w-full justify-between',
        )}
      >
        {/* On a phone held sideways the stack has no room for it. */}
        <div className={cx('flex', narrow && '[@media(height<27rem)]:hidden')}>{volume}</div>
        <div className={cx('flex items-center', narrow ? 'flex-col gap-0.5' : 'gap-1')}>
          {play}
          {next}
        </div>
      </div>
    </>
  );
}
