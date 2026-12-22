'use client';

import type { ReactNode } from 'react';
import { useDawahChoices } from '@/lib/dawah/seen';

/** The home page's latest videos, with or without Shorts, as the visitor chose in the section. */
export function HomeLatest({ all, noShorts }: { all: ReactNode; noShorts: ReactNode }) {
  return useDawahChoices().shorts ? all : noShorts;
}
