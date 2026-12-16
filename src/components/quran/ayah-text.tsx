import { Fragment } from 'react';
import { lineBreakSegments } from '@/lib/line-breaks';

/**
 * The words of one Ayah, exactly as stored, with pause marks, the sajdah sign and the rub el hizb
 * kept on the line of their word (see lib/line-breaks). Only wrapping changes; the text is the same.
 */
export function AyahText({ text }: { text: string }) {
  return lineBreakSegments(text).map((segment) =>
    segment.keep ? (
      <span key={segment.start} className="whitespace-nowrap">
        {segment.text}
      </span>
    ) : (
      <Fragment key={segment.start}>{segment.text}</Fragment>
    ),
  );
}
