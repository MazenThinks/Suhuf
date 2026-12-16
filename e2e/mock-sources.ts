import { readFileSync } from 'node:fs';
import type { BrowserContext } from '@playwright/test';

/*
 * Mocked sources for the player tests: audio and timings never depend on the network. The mocked
 * timings put Ayah n at n seconds (the Bismillah at 0.1 s), and every Surah file is silence that
 * runs on for TAIL seconds after its last Ayah starts, so a Surah never ends while a test is still
 * looking at it. These timings are test data, used only in tests.
 */

const surahs = (
  JSON.parse(readFileSync('content/surahs.json', 'utf8')) as { surahs: { ayahCount: number }[] }
).surahs;

/** Silence as an 8 kHz, 8-bit mono WAV file. */
function silentWav(seconds: number): Buffer {
  const rate = 8000;
  const samples = Math.round(rate * seconds);
  const wav = Buffer.alloc(44 + samples, 128);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples, 40);
  return wav;
}

const CORS = { 'access-control-allow-origin': '*' };

/** Answers an audio request the way mp3quran and EveryAyah do: with byte ranges (seeking needs them). */
function audioResponse(range: string | undefined, body: Buffer) {
  const headers = { ...CORS, 'content-type': 'audio/wav', 'accept-ranges': 'bytes' };
  const match = /^bytes=(\d+)-(\d*)$/.exec(range ?? '');
  if (!match) return { status: 200, headers, body };
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), body.length - 1) : body.length - 1;
  return {
    status: 206,
    headers: { ...headers, 'content-range': `bytes ${start}-${end}/${body.length}` },
    body: body.subarray(start, end + 1),
  };
}

export const TAIL = 30;

/**
 * Mocks mp3quran audio and timings, EveryAyah files and Al-Quran Cloud translations, and records
 * the Ayahs each page highlights.
 */
export async function mockSources(
  context: BrowserContext,
  { timings = true }: { timings?: boolean } = {},
): Promise<string[]> {
  await context.addInitScript(() => {
    const trail: string[] = [];
    let last: string | null = null;
    Object.assign(window, { __highlights: trail });
    new MutationObserver(() => {
      const id = document.querySelector('main [aria-current="true"]')?.id || null;
      if (id && id !== last) trail.push(id);
      last = id;
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-current'],
    });
  });
  const requested: string[] = [];
  await context.route('https://api.alquran.cloud/**', (route) => {
    const match = /\/surah\/(\d+)\/([^/]+)$/.exec(route.request().url());
    const count = surahs[Number(match?.[1]) - 1]?.ayahCount ?? 0;
    return route.fulfill({
      headers: CORS,
      json: {
        code: 200,
        data: {
          ayahs: Array.from({ length: count }, (_, i) => ({
            numberInSurah: i + 1,
            text: `[test] ${match?.[2]} ${match?.[1]}:${i + 1}`,
          })),
        },
      },
    });
  });
  await context.route(/^https:\/\/server\d+\.mp3quran\.net\/.+\/(\d{3})\.mp3$/, (route) => {
    requested.push(route.request().url());
    const surah = Number(/(\d{3})\.mp3$/.exec(route.request().url())?.[1]);
    const count = surahs[surah - 1]?.ayahCount ?? 1;
    return route.fulfill(audioResponse(route.request().headers().range, silentWav(count + TAIL)));
  });
  await context.route('https://everyayah.com/data/**', (route) => {
    requested.push(route.request().url());
    return route.fulfill(audioResponse(route.request().headers().range, silentWav(1)));
  });
  await context.route('https://api.mp3quran.net/v4/**', (route) => {
    const url = route.request().url();
    requested.push(url);
    const match = /\/surahs\/(\d+)\/ayah-timings$/.exec(url);
    if (!match || !timings) {
      return route.fulfill({ status: 404, headers: CORS, json: { error: { code: 'not_found' } } });
    }
    const surah = Number(match[1]);
    const count = surahs[surah - 1]?.ayahCount ?? 0;
    const ayahs = [
      ...(surah === 1 || surah === 9 ? [] : [[0, 100, 900]]),
      ...Array.from({ length: count }, (_, i) => [i + 1, (i + 1) * 1000, (i + 1) * 1000 + 800]),
    ];
    return route.fulfill({ headers: CORS, json: { data: { surah, complete: true, ayahs } } });
  });
  return requested;
}
