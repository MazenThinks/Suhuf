/**
 * Who a visitor follows (spec §4.8), kept on their device as one list of ids (`suhuf.dawah`, seen.ts):
 * a scholar's id for everything of theirs, channels added later included, or a YouTube channel's id
 * for that channel alone. Channels are also what YouTube tells of uploads by, so the same list says
 * which channels to be told about, should Suhuf ever send notifications (docs/LIVE_UPDATES_PLAN.md).
 */
import type { SourceChannel, Video } from './model';

export type Follows = readonly string[];

/** A channel is followed by itself, or with a scholar whose it is. */
export const followsChannel = (
  follows: Follows,
  { id, scholars }: Pick<SourceChannel, 'id' | 'scholars'>,
) => follows.includes(id) || scholars.some((scholar) => follows.includes(scholar));

/** A video is a followed scholar's (a guest's too), or on a followed channel. */
export const followsVideo = (follows: Follows, { channel, scholars }: Video) =>
  followsChannel(follows, { id: channel ?? '', scholars });

/** `id`: a scholar's or a channel's. */
export function isFollowed(follows: Follows, id: string, channels: readonly SourceChannel[]) {
  const channel = channels.find((c) => c.id === id);
  return channel ? followsChannel(follows, channel) : follows.includes(id);
}

/**
 * Follow, or stop following. One channel left out of a scholar followed whole leaves their others
 * followed; the last of a scholar's channels followed makes it the scholar.
 */
export function withFollow(
  follows: Follows,
  id: string,
  on: boolean,
  channels: readonly SourceChannel[],
): string[] {
  const of = (scholar: string) => channels.filter((c) => c.scholars.includes(scholar));
  const next = new Set(follows);
  const channel = channels.find((c) => c.id === id);
  if (!channel) {
    for (const each of of(id)) next.delete(each.id);
    if (on) next.add(id);
    else next.delete(id);
  } else if (on) {
    next.add(id);
    for (const scholar of channel.scholars)
      if (of(scholar).every((c) => followsChannel([...next], c))) {
        for (const each of of(scholar)) next.delete(each.id);
        next.add(scholar);
      }
  } else {
    for (const scholar of channel.scholars)
      if (next.delete(scholar)) for (const each of of(scholar)) next.add(each.id);
    next.delete(id);
  }
  return [...next];
}
