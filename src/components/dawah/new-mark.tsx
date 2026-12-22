'use client';

import { useSomethingNew } from '@/lib/dawah/seen';

/** The mark on "Dawah" in the menus: something came since the visitor last opened it. */
export function NewMark({
  latest,
  label,
  className,
}: {
  /** The newest arrival when the site was built. */
  latest: string;
  label: string;
  className: string;
}) {
  if (!useSomethingNew(latest)) return null;
  return (
    <>
      <span
        aria-hidden="true"
        data-dawah-new
        className={`${className} size-2 rounded-full bg-accent ring-2 ring-paper`}
      />
      <span className="sr-only">{label}</span>
    </>
  );
}
