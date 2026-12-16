import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';

/**
 * Phase 6 exit check (roadmap): every recording offered plays, through the app, with real audio
 * and real timings from mp3quran.net and EveryAyah. It uses the network, so it runs only on
 * request: `pnpm smoke:reciters` (SUHUF_SMOKE=1). Al-Fatiha, or a recording's first Surah when it
 * doesn't include Al-Fatiha.
 *
 * For each recording: Listen in the reader; the file must play past two seconds without an error,
 * and the full player must state the sync the catalog promises (published timings followed, VBR
 * followed from the start, EveryAyah files, or not available).
 */

type Recitation = {
  code: string;
  surahs: string;
  timed: string;
  everyAyah?: string;
  vbr?: true;
};

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const recitations = (readJson('content/reciters.json') as { recitations: Recitation[] })
  .recitations;
const surahs = (readJson('content/surahs.json') as { surahs: { transliteration: string }[] })
  .surahs;
const player = readJson('src/messages/en.json').Player as Record<string, string>;

function ranges(text: string): number[] {
  const numbers: number[] = [];
  for (const part of text ? text.split(',') : []) {
    const [from, to = from] = part.split('-').map(Number);
    for (let n = from ?? 0; n <= (to ?? 0); n++) numbers.push(n);
  }
  return numbers;
}

/** The sync line the full player must show for this recording of this Surah. */
function expectedSync(r: Recitation, surah: number): string | undefined {
  if (ranges(r.timed).includes(surah)) return r.vbr ? player.syncFromStart : player.syncAvailable;
  return r.everyAyah ? player.syncPerAyah : player.syncUnavailable;
}

/** Keeps a handle on the audio element the engine creates outside the page's DOM. */
async function captureAudio(page: Page) {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      (window as unknown as { __audio: HTMLMediaElement }).__audio = this;
      this.muted = true;
      return play.call(this);
    };
  });
}

test.describe.configure({ mode: 'parallel' });

for (const r of recitations) {
  const covered = ranges(r.surahs);
  const surah = covered.includes(1) ? 1 : (covered[0] ?? 1);
  test(`${r.code} plays Surah ${surah}`, async ({ page, context }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await context.addInitScript((code) => {
      localStorage.setItem(
        'suhuf.preferences',
        JSON.stringify({ state: { recitation: code, translation: null }, version: 2 }),
      );
    }, r.code);
    await captureAudio(page);
    await page.goto(`/en/quran/${surah}/`);
    const name = surahs[surah - 1]?.transliteration ?? '';
    await page.getByRole('button', { name: `Listen to Surah ${name}` }).click();

    // The file plays: two seconds in, no media error.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const audio = (window as unknown as { __audio?: HTMLMediaElement }).__audio;
            if (!audio) return 'no audio element';
            if (audio.error) return `media error ${audio.error.code}`;
            return audio.currentTime > 2 && !audio.paused ? 'playing' : `at ${audio.currentTime}`;
          }),
        { timeout: 60_000, intervals: [500] },
      )
      .toBe('playing');

    const src = await page.evaluate(
      () => (window as unknown as { __audio: HTMLMediaElement }).__audio.currentSrc,
    );
    if (expectedSync(r, surah) === player.syncPerAyah) expect(src).toContain('everyayah.com');
    else expect(src).toMatch(/mp3quran\.net\/.+\/\d{3}\.mp3$/);

    // The full player states the sync the catalog promises.
    await page
      .locator('[data-player-docked]')
      .getByRole('button', { name: /^Open player/ })
      .click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(expectedSync(r, surah) ?? '', { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    expect(errors).toEqual([]);
  });
}
