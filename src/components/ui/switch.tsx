'use client';

import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';

/** An on/off switch with its label (design system §5): one real button, role "switch". */
export function Switch({
  checked,
  onChange,
  children,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cx(
        'touch-area group inline-flex items-center gap-2 rounded-control text-sm text-ink-muted hover:text-ink aria-checked:text-ink',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="relative h-5 w-9 shrink-0 rounded-full bg-ink-faint transition-colors duration-200 group-aria-checked:bg-accent motion-reduce:transition-none"
      >
        <span className="absolute top-0.5 start-0.5 size-4 rounded-full bg-paper shadow-sm transition-[inset-inline-start] duration-200 group-aria-checked:start-4.5 motion-reduce:transition-none" />
      </span>
      {children}
    </button>
  );
}
