import {
  type Ambience,
  type Bed,
  gainOf,
  making,
  mixed,
  type Stereo,
  voiceLevel,
} from './ambience';
import { type AyahSound, SAMPLE_RATE } from './audio';
import { breathe } from './breathe';

/**
 * The sound bed at work (ambience.ts makes its sounds): mixed into a video's sound, or played with
 * the recitation so its levels can be set by ear before the video is made. Both use the same gains.
 */

const made = new Map<Ambience, Promise<Stereo>>();

/** A sound, made once, a few milliseconds at a time so that the page never stands still. */
function soundOf(kind: Ambience): Promise<Stereo> {
  let sound = made.get(kind);
  if (!sound) {
    sound = (async () => {
      const work = making(kind, SAMPLE_RATE);
      let rested = performance.now();
      for (;;) {
        const step = work.next();
        if (step.done) return step.value;
        if (performance.now() - rested > 12) {
          await breathe();
          rested = performance.now();
        }
      }
    })();
    sound.catch(() => made.delete(kind));
    made.set(kind, sound);
  }
  return sound;
}

/** Lets go of the sounds made: some megabytes each. */
export const forgetSounds = () => made.clear();

const kindsOf = (bed: Bed) =>
  (Object.entries(bed) as [Ambience, number][]).filter(([, level]) => level > 0);

/** The recitation from the sample `at` on, in silence `length` samples long. */
function placed(channels: Stereo, at: number, length: number): Stereo {
  const all = [new Float32Array(length), new Float32Array(length)] as Stereo;
  channels.forEach((channel, n) => {
    all[n]?.set(channel.subarray(0, Math.max(0, length - at)), at);
  });
  return all;
}

/**
 * The recitation with its bed, `length` samples long, beginning at the sample `at` (after a video's
 * opening, whose silence the bed fills). With neither, the recitation as it is.
 */
export async function withBed(sound: AyahSound, bed: Bed, length: number, at = 0): Promise<Stereo> {
  const kinds = kindsOf(bed);
  const heard = at ? placed(sound.channels, at, length) : sound.channels;
  if (!kinds.length) return heard;
  const voice = voiceLevel(sound.channels[0], SAMPLE_RATE);
  const beds: { sound: Stereo; gain: number }[] = [];
  for (const [kind, level] of kinds)
    beds.push({ sound: await soundOf(kind), gain: gainOf(level, voice) });
  return mixed(heard, beds, length, SAMPLE_RATE);
}

export type Listening = { set: (bed: Bed) => void; stop: () => void };

/**
 * Plays the recitation over its bed, once. Called in the press itself: some browsers let a page
 * begin a sound only then, so the recitation may still be on its way (`getSound`). `onEnd` comes
 * once, however it ends, with the error if there was one.
 */
export function listen(
  getSound: () => Promise<AyahSound>,
  bed: Bed,
  onStart: () => void,
  onEnd: (error?: unknown) => void,
): Listening {
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  void context.resume();
  let wanted = bed;
  let voice = 0;
  let ended = false;
  const playing = new Map<Ambience, GainNode>();

  const end = (error?: unknown) => {
    if (ended) return;
    ended = true;
    void context.close();
    onEnd(error);
  };
  const play = ([left, right]: Stereo, loop: boolean, gain: number) => {
    const buffer = context.createBuffer(2, left.length, SAMPLE_RATE);
    buffer.copyToChannel(left, 0);
    buffer.copyToChannel(right, 1);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    const volume = context.createGain();
    volume.gain.value = gain;
    source.connect(volume).connect(context.destination);
    source.start();
    return { source, volume };
  };
  // Each level eases to what is asked for; a sound asked for the first time is made, then joins.
  const follow = async () => {
    for (const [kind, volume] of playing)
      volume.gain.setTargetAtTime(gainOf(wanted[kind] ?? 0, voice), context.currentTime, 0.08);
    for (const [kind] of kindsOf(wanted)) {
      if (playing.has(kind)) continue;
      const sound = await soundOf(kind);
      if (ended || playing.has(kind)) continue;
      const { volume } = play(sound, true, 0);
      playing.set(kind, volume);
      volume.gain.setTargetAtTime(gainOf(wanted[kind] ?? 0, voice), context.currentTime, 0.25);
    }
  };
  void (async () => {
    const sound = await getSound();
    if (ended) return;
    voice = voiceLevel(sound.channels[0], SAMPLE_RATE);
    await follow();
    if (ended) return;
    play(sound.channels, false, 1).source.onended = () => end();
    onStart();
  })().catch(end);
  return {
    set: (next) => {
      wanted = next;
      if (voice > 0) void follow().catch(end);
    },
    stop: () => end(),
  };
}
