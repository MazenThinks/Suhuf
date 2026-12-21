import { Fragment } from 'react';
import { lineBreakSegments, wordGroups } from '@/lib/line-breaks';

/**
 * The words of one Ayah, exactly as stored, with pause marks, the sajdah sign and the rub el hizb
 * kept on the line of their word (see lib/line-breaks). Only wrapping changes; the text is the same.
 *
 * `words`: each word (with the signs kept on its line) in a span of its own (data-w), the spaces
 * between them as they are, so Mushaf flow can fill its lines word by word (lib/mushaf-lines).
 * `breaks`: the words (from 0) that begin a printed line, each after a <br data-l> (shown only in
 * Mushaf flow's printed lines; see mushaf-view FlowText).
 */
export function AyahText({
  text,
  words = false,
  breaks = [],
}: {
  text: string;
  words?: boolean;
  breaks?: readonly number[];
}) {
  if (words) {
    return wordGroups(text).map((group, i) => (
      <Fragment key={group.start}>
        {i > 0 && ' '}
        {i > 0 && breaks.includes(i) && <br data-l="" />}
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
