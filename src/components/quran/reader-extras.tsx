'use client';

import { type ComponentProps, useEffect } from 'react';
import { watchSelection } from '@/lib/selection-band';
import AyahMenu from './ayah-menu';
import { ResumeReading } from './resume-reading';

export type { AyahMenuRequest } from './ayah-menu';

/**
 * What the reader loads once its page is up, in one file on demand, so none of it weighs on a first
 * load: the menu for Ayahs picked in the text, the selection's own band, and the reader's last
 * place, kept and offered.
 */
export default function ReaderExtras(props: ComponentProps<typeof AyahMenu>) {
  const { view, scope } = props;
  useEffect(() => (view.current ? watchSelection(view.current) : undefined), [view]);
  return (
    <>
      <AyahMenu {...props} />
      <ResumeReading framed={/^(focus|slide)/.test(scope)} />
    </>
  );
}
