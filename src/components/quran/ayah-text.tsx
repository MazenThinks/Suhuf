import { Fragment } from 'react';
import { lineBreakSegments, wordGroups } from '@/lib/line-breaks';

/**
 * The words of one Ayah, exactly as stored, with pause marks, the sajdah sign and the rub el hizb
 * kept on the line of their word (see lib/line-breaks). Only wrapping changes; the text is the same.
 *
 * `words`: each word (with the signs kept on its line) in a span of its own (data-w), the spaces
 * between them as they are, so Mushaf flow can fill its lines word by word (lib/mushaf-lines).
 */
export function AyahText({ text, words = false }: { text: string; words?: boolean }) {
  if (words) {
    return wordGroups(text).map((group, i) => (
      <Fragment key={group.start}>
        {i > 0 && ' '}
        <span data-w="" className={group.keep ? 'whitespace-nowrap' : undefined}>
          {group.text}
        </span>
      </Fragment>
    ));
  }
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
