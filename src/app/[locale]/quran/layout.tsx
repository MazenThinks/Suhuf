import type { ReactNode } from 'react';
import { QuranWorkspace } from '@/components/workspace/quran-workspace';

/**
 * Every Quran page sits in the workspace (Surahs, the page, Reciters), which stays mounted while
 * the reader moves between Surahs.
 */
export default function QuranLayout({ children }: { children: ReactNode }) {
  return <QuranWorkspace>{children}</QuranWorkspace>;
}
