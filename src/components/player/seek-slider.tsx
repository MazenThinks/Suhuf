'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { formatDuration, formatNumber } from '@/lib/format';

/** A native range input drawn over its own track (globals.css, `.seek-slider`). */
function Slider({
  min,
  max,
  value,
  loaded,
  text,
  disabled,
  onChange,
}: {
  min: number;
  max: number;
  value: number;
  /** How far is loaded, as a share of the track. */
  loaded: number;
  text: string;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const t = useTranslations('Player');
  const share = (value - min) / Math.max(1, max - min);
  return (
    <div className="relative" dir="ltr">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-[0.4375rem] top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-rule"
      >
        <div
          className="absolute inset-y-0 left-0 bg-ink-faint"
          style={{ width: `${Math.min(1, loaded) * 100}%` }}
        />
        <div
          className="absolute inset-y-0 left-0 bg-accent"
          style={{ width: `${Math.min(1, share) * 100}%` }}
        />
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label={t('seek')}
        aria-valuetext={text}
        className="seek-slider relative block w-full"
      />
    </div>
  );
}

/**
 * Where the recitation is, and the way to move in it; its track shows what is loaded too. In the
 * player's full controls and the mini-player: only one of the two is ever shown.
 */
export function SeekSlider({
  position,
  duration,
  buffered = 0,
  onSeek,
}: {
  /** Seconds */
  position: number;
  /** Seconds */
  duration: number;
  /** Seconds buffered ahead of the position. */
  buffered?: number;
  onSeek?: (seconds: number) => void;
}) {
  const t = useTranslations('Player');
  const locale = useLocale();
  const max = Math.max(1, Math.floor(duration));
  return (
    <Slider
      min={0}
      max={max}
      value={Math.min(Math.floor(position), max)}
      loaded={duration > 0 ? (position + buffered) / duration : 0}
      text={t('positionText', {
        position: formatDuration(position, locale),
        duration: formatDuration(duration, locale),
      })}
      disabled={!onSeek || duration <= 0}
      onChange={(seconds) => onSeek?.(seconds)}
    />
  );
}

/** A drag passes over many Ayahs, each its own file: only the one it rests on is loaded. */
const REST_MS = 200;

/**
 * The mini-player's slider for a recording kept as one file per Ayah: its place among the Ayahs of
 * the range, and the way to any of them. (A file's own seconds would start again at every Ayah.)
 */
export function AyahSlider({
  from,
  to,
  current,
  total,
  onAyah,
}: {
  from: number;
  to: number;
  current: number;
  /** The Surah's Ayahs. */
  total: number;
  onAyah: (ayah: number) => void;
}) {
  const t = useTranslations('Player');
  const locale = useLocale();
  const [chosen, setChosen] = useState<number | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const value = Math.min(to, Math.max(from, chosen ?? current));
  return (
    <Slider
      min={from}
      max={to}
      value={value}
      loaded={0}
      text={t('ayahProgress', {
        number: formatNumber(value, locale),
        total: formatNumber(total, locale),
      })}
      disabled={false}
      onChange={(ayah) => {
        setChosen(ayah);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          setChosen(null);
          onAyah(ayah);
        }, REST_MS);
      }}
    />
  );
}
