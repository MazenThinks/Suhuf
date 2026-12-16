import { CircleAlert, Inbox, Info, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';

const icons = { empty: Inbox, error: CircleAlert, info: Info, offline: WifiOff };

/**
 * Empty, error, offline and information states (design system §5): one sentence, at most one action,
 * no technical jargon.
 */
export function Notice({
  kind,
  children,
  action,
}: {
  kind: keyof typeof icons;
  children: ReactNode;
  action?: ReactNode;
}) {
  const Icon = icons[kind];
  return (
    <div className="flex flex-col items-start gap-3 rounded-sheet border border-rule bg-paper-raised p-4 sm:flex-row sm:items-center">
      <Icon
        aria-hidden="true"
        strokeWidth={1.5}
        className={cx('size-5 shrink-0', kind === 'error' ? 'text-danger' : 'text-ink-muted')}
      />
      <p className="flex-1 text-ink-muted">{children}</p>
      {action}
    </div>
  );
}
