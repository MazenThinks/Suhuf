import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import { hydrated, message, savePreferences } from './helpers';
import { mockSources } from './mock-sources';
import { expect, test } from './test';

/*
 * Sharing Ayahs as text, a picture or a video (the owner's twenty-first pass). What a card draws is
 * checked against Tanzil's text for every Ayah in tests/share.test.ts; here, the dialog, and the
 * files it makes in the browser.
 */

const quran = JSON.parse(readFileSync('content/quran-uthmani.json', 'utf8')) as {
  surahs: string[][];
};
const tanzil = (surah: number, ayah: number) => quran.surahs[surah - 1]?.[ayah - 1] ?? '';

const CORS = { 'access-control-allow-origin': '*' };

/**
 * Recordings as mp3quran serves them, for cutting a video's sound: silence as constant-bitrate MP3
 * (44.1 kHz, 128 kbit/s: frames of zeros), answered by byte range.
 */
async function mockMp3(context: BrowserContext): Promise<number[]> {
  const sent: number[] = [];
  const frames = Math.ceil((40 * 44100) / 1152);
  const file = Buffer.alloc(frames * 417);
  for (let i = 0; i < frames; i++) file.set([0xff, 0xfb, 0x90, 0x64], i * 417);
  await context.route(/^https:\/\/server\d+\.mp3quran\.net\/.+\/\d{3}\.mp3$/, (route) => {
    const headers = { ...CORS, 'content-type': 'audio/mpeg', 'accept-ranges': 'bytes' };
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? '');
    const start = Number(range?.[1] ?? 0);
    const end = Math.min(range?.[2] ? Number(range[2]) : file.length - 1, file.length - 1);
    const body = file.subarray(start, end + 1);
    sent.push(body.length);
    return route.fulfill({
      status: range ? 206 : 200,
      headers: range
        ? {
            ...headers,
            'content-range': `bytes ${start}-${end}/${file.length}`,
            'access-control-expose-headers': 'content-range',
          }
        : headers,
      body,
    });
  });
  return sent;
}

/** Opens the share dialog from an Ayah's own Share button. */
async function openShare(page: Page, surah: number, ayah: number, locale: 'en' | 'ar' = 'en') {
  await page.goto(`/${locale}/quran/${surah}/`);
  await hydrated(page);
  const block = page.locator(`#ayah-${surah}-${ayah}`);
  await block.hover();
  const button = block.getByRole('button', { name: message(locale, 'Quran.actions.share') });
  await button.click();
  const dialog = page.locator('[data-share-dialog]');
  await expect(dialog).toBeVisible();
  return { dialog, button };
}

const chooseKind = (page: Page, kind: 'text' | 'photo' | 'video', locale: 'en' | 'ar' = 'en') =>
  page
    .locator('[data-share-dialog] label')
    .filter({ hasText: message(locale, `Share.kinds.${kind}`) })
    .click();

test('as text: the Ayahs between ornate brackets with their reference, byte for byte, and a link', async ({
  page,
  context,
  baseURL,
}) => {
  const problems = watchConsole(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await mockSources(context);
  await savePreferences(context, { translation: null, ayahDisplay: 'lines' });
  const { dialog, button } = await openShare(page, 2, 8);
  const copied = () => page.evaluate(() => navigator.clipboard.readText());
  await dialog.getByRole('button', { name: 'Copy text' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Text copied');
  expect(await copied()).toBe(`﴿${tanzil(2, 8)}﴾ [Al-Baqara: 8]`);
  // To a later Ayah: each after its number, then the range.
  await dialog.getByLabel('To Ayah').selectOption('9');
  await expect(page.locator('[data-share-text]')).toContainText('[Al-Baqara: 8–9]');
  await dialog.getByRole('button', { name: 'Copy text' }).click();
  await expect.poll(copied).toContain('[Al-Baqara: 8–9]');
  const text = await copied();
  expect(text).toContain(tanzil(2, 8));
  expect(text).toContain(tanzil(2, 9));
  await dialog.getByRole('button', { name: 'Copy link' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Link copied');
  expect(await copied()).toBe(`${baseURL}/en/quran/2/#ayah-8`);
  // Closed, focus is back where it was.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
  expect(problems).toEqual([]);
});

/**
 * What is written on the cards and videos made from here on, besides the words of these Ayahs and
 * their numbered signs: every text given to a canvas.
 */
async function writtenOnCards(page: Page, surah: number, ayahs: readonly number[]) {
  await page.addInitScript(() => {
    const written = new Set<string>();
    (window as unknown as { __written: Set<string> }).__written = written;
    const write = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...place) {
      written.add(text);
      write.call(this, text, ...place);
    };
  });
  const words = new Set(ayahs.flatMap((ayah) => tanzil(surah, ayah).split(' ')));
  return async () => {
    const all = await page.evaluate(() => [
      ...(window as unknown as { __written: Set<string> }).__written,
    ]);
    expect(all.some((text) => words.has(text))).toBe(true);
    return all.filter((text) => !words.has(text.trim()) && !text.startsWith('۝'));
  };
}

test('as a picture: drawn in each shape, light or dark, and saved as a PNG', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  await savePreferences(context, { translation: null, ayahDisplay: 'lines' });
  const written = await writtenOnCards(page, 2, [8]);
  const { dialog } = await openShare(page, 2, 8);
  await chooseKind(page, 'photo');
  const photo = page.locator('[data-share-photo]');
  const size = () =>
    photo.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]);
  const corner = () =>
    photo.evaluate((img: HTMLImageElement) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
      pen.drawImage(img, 0, 0);
      return Math.max(...pen.getImageData(0, 0, 1, 1).data.slice(0, 3));
    });
  await expect(photo).toHaveAttribute('alt', 'Share card: Al-Baqara 8');
  await expect.poll(async () => (await size())[0]).toBe(1560);
  await dialog.getByText('Square', { exact: true }).click();
  await expect.poll(size).toEqual([1080, 1080]);
  await dialog.getByText('Story', { exact: true }).click();
  await expect.poll(size).toEqual([1080, 1920]);
  await dialog.getByText('Light', { exact: true }).click();
  await expect.poll(corner).toBeGreaterThan(200);
  await dialog.getByText('Dark', { exact: true }).click();
  await expect.poll(corner).toBeLessThan(60);
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.png$/);
  const png = readFileSync(await file.path());
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);
  // The Ayah and Suhuf's mark, and nothing else (the owner's twenty-eighth pass).
  expect(await written()).toEqual(['صُحُف']);
  expect(problems).toEqual([]);
});

test('the rounded frame: on at first, one switch for the picture and the video', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await savePreferences(context, { translation: null, ayahDisplay: 'lines', theme: 'light' });
  const { dialog } = await openShare(page, 2, 8);
  const card = dialog.getByAltText('Share card: Al-Baqara 8');
  const frame = dialog.getByRole('switch', { name: 'Rounded frame' });
  /** The card's width, and its colours: at its four corners, and inwards from its left side. */
  const look = () =>
    card.evaluate((img: HTMLImageElement) => {
      const canvas = document.createElement('canvas');
      const [w, h] = [img.naturalWidth, img.naturalHeight];
      canvas.width = w;
      canvas.height = h;
      const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
      pen.drawImage(img, 0, 0);
      const at = (x: number, y: number) =>
        [...pen.getImageData(x, y, 1, 1).data.slice(0, 3)]
          .map((part) => part.toString(16).padStart(2, '0'))
          .join('');
      const inset = w === 1560 ? 36 : 26;
      return [
        `${w}`,
        ...[at(2, 2), at(w - 3, 2), at(2, h - 3), at(w - 3, h - 3)],
        // Where a square corner would be, the surround still shows.
        at(inset + 6, inset + 6),
        ...[at(inset - 2, h >> 1), at(inset + 4, h >> 1)],
      ].join(' ');
    });
  const [around, edge, paper] = ['e6d6c1', 'cdb294', 'fffdf8'];
  const framed = (width: number) => [width, ...Array(5).fill(around), edge, paper].join(' ');
  const bare = (width: number) => [width, ...Array(7).fill(paper)].join(' ');

  await chooseKind(page, 'photo');
  await expect(frame).toBeChecked();
  await expect.poll(look).toBe(framed(1560));
  await dialog.getByText('Square', { exact: true }).click();
  await expect.poll(look).toBe(framed(1080));
  // Off by the keyboard: the card fills the picture, in every shape.
  await frame.focus();
  await page.keyboard.press('Space');
  await expect(frame).not.toBeChecked();
  await expect.poll(look).toBe(bare(1080));
  await dialog.getByText('Wide', { exact: true }).click();
  await expect.poll(look).toBe(bare(1560));
  // The same choice for the video, and back.
  await chooseKind(page, 'video');
  await expect(frame).not.toBeChecked();
  await expect.poll(look).toBe(bare(1080));
  await frame.click();
  await expect.poll(look).toBe(framed(1080));
  await chooseKind(page, 'photo');
  await expect(frame).toBeChecked();
  await expect.poll(look).toBe(framed(1560));
});

test("as a video: the chosen reciter's own cut of these Ayahs, made in the browser, with its limits said", async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  const sent = await mockMp3(context);
  // The recording's published word times, as mp3quran.net gives them: Ayah 2 from 2 s, 3 from 3 s.
  const asked: string[] = [];
  await context.route(/\/surahs\/112\/word-timings/, (route) => {
    asked.push(new URL(route.request().url()).search);
    const words = [
      [2, 1, 2000, 2200, 1],
      [2, 2, 2200, 2800, 1],
      ...[0, 1, 2, 3].map((i) => [3, i + 1, 3000 + i * 200, 3200 + i * 200, 1]),
    ];
    return route.fulfill({ headers: CORS, json: { data: { surah: 112, words, estimated: [] } } });
  });
  const written = await writtenOnCards(page, 112, [2, 3]);
  await savePreferences(context, { translation: null, ayahDisplay: 'lines', theme: 'light' });
  const { dialog } = await openShare(page, 112, 2);
  await dialog.getByLabel('To Ayah').selectOption('3');
  await chooseKind(page, 'video');
  await expect(dialog).toContainText('Mishary Alafasi');
  await expect(dialog).toContainText('nothing is uploaded. Up to 3 minutes.');
  await expect(dialog).toContainText('The words follow the times published for this recording.');
  await dialog.getByText('Light', { exact: true }).click();
  // Here (Chromium without an AAC encoder) the sound is Opus, and the dialog says what that means.
  const aac = await page.evaluate(
    async () =>
      typeof AudioEncoder !== 'undefined' &&
      (
        await AudioEncoder.isConfigSupported({
          codec: 'mp4a.40.2',
          sampleRate: 48000,
          numberOfChannels: 2,
          bitrate: 128000,
        })
      ).supported === true,
  );
  if (!aac) await expect(dialog).toContainText("This browser can't write AAC sound");
  await dialog.getByRole('button', { name: 'Make the video' }).click();
  const video = page.locator('[data-share-video]');
  await expect(video).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole('status')).toHaveText('The video is ready');
  const made = () =>
    video.evaluate((v: HTMLVideoElement) => [v.videoWidth, v.videoHeight, v.duration]);
  await expect.poll(async () => (await made())[0]).toBe(1080);
  const [, height, duration] = await made();
  expect(height).toBe(1080);
  // Ayahs 2 and 3: from 2 s to 4 s in the mocked timings.
  expect(duration).toBeGreaterThan(1.5);
  expect(duration).toBeLessThan(3);
  // The word being recited, to the time published: the accent's right edge moves left at each word.
  const edges = await video.evaluate(async (v: HTMLVideoElement) => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [v.videoWidth, v.videoHeight];
    const pen = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    const found: number[] = [];
    // Ayah 3's four words, each a moment before the next begins.
    for (const time of [1.18, 1.38, 1.58, 1.78]) {
      await new Promise((resolve) => {
        v.addEventListener('seeked', resolve, { once: true });
        v.currentTime = time;
      });
      pen.drawImage(v, 0, 0);
      const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
      let right = 0;
      for (let y = 230; y < 740; y += 3)
        for (let x = 40; x < 1040; x++) {
          const i = (y * canvas.width + x) * 4;
          const [red = 0, green = 0, blue = 0] = data.subarray(i, i + 3);
          if (red - green > 70 && red - blue > 100) right = Math.max(right, x);
        }
      found.push(right);
    }
    return found;
  });
  expect(edges[3]).toBeGreaterThan(0);
  for (const i of [1, 2, 3]) expect(edges[i]).toBeLessThan((edges[i - 1] ?? 0) - 30);
  expect(new Set(asked)).toContain('?ayah=2-3&estimate=false');
  expect(new Set(await written())).toEqual(new Set(['صُحُف', 'Mishary Alafasi']));
  // Only those seconds of the recording were asked for, not the whole Surah.
  expect(sent.reduce((sum, n) => sum + n, 0)).toBeLessThan(200_000);
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/\.(mp4|webm)$/);
  expect(problems).toEqual([]);
});

/** A recitation to be seen and heard: a tone for each Ayah's file, with a breath in the middle. */
function toneWav(seconds: number, breath: [number, number]): Buffer {
  const rate = 16_000;
  const count = seconds * rate;
  const file = Buffer.alloc(44 + count * 2);
  file.write('RIFF', 0);
  file.writeUInt32LE(36 + count * 2, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(rate, 24);
  file.writeUInt32LE(rate * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36);
  file.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) {
    const t = i / rate;
    const on = t > 0.1 && t < seconds - 0.1 && !(t > breath[0] && t < breath[1]);
    file.writeInt16LE(on ? 9000 * Math.sin(2 * Math.PI * 200 * t) : 0, 44 + i * 2);
  }
  return file;
}

test('a video follows the words, keeps what was recited, has soft corners or none, and may have rain under it', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  // No published times for this recording: its per-Ayah files are used.
  await context.route(/^https:\/\/server\d+\.mp3quran\.net\//, (route) => route.abort());
  await context.route(/^https:\/\/everyayah\.com\/data\//, (route) =>
    route.fulfill({
      headers: { ...CORS, 'content-type': 'audio/wav' },
      body: toneWav(4, [1.6, 2.4]),
    }),
  );
  await savePreferences(context, { translation: null, ayahDisplay: 'lines', theme: 'light' });
  const { dialog } = await openShare(page, 112, 4);
  await chooseKind(page, 'video');
  await expect(dialog.getByRole('switch', { name: 'Word by word' })).toBeChecked();
  await expect(dialog).toContainText('the words follow an estimate');
  await dialog.getByText('Light', { exact: true }).click();
  const make = dialog.getByRole('button', { name: 'Make the video' });
  const video = page.locator('[data-share-video]');
  /** The finished file: colours in its pictures at some moments, and how loud its breath is. */
  const look = () =>
    video.evaluate(async (v: HTMLVideoElement) => {
      if (v.readyState < 1)
        await new Promise((resolve) => v.addEventListener('loadeddata', resolve));
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [v.videoWidth, v.videoHeight];
      const pen = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
      const at = async (time: number) => {
        await new Promise((resolve) => {
          v.addEventListener('seeked', resolve, { once: true });
          v.currentTime = time;
        });
        pen.drawImage(v, 0, 0);
        const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
        const near = (x: number, y: number, [r, g, b]: number[]) => {
          const i = (y * canvas.width + x) * 4;
          return (
            Math.abs((data[i] ?? 0) - (r ?? 0)) < 9 &&
            Math.abs((data[i + 1] ?? 0) - (g ?? 0)) < 9 &&
            Math.abs((data[i + 2] ?? 0) - (b ?? 0)) < 9
          );
        };
        // The Ayah's words by their own colour (its numbered sign is brown, and none of these).
        const words = { played: 0, now: 0, ahead: 0, paper: 0 };
        for (let y = 230; y < 740; y += 2)
          for (let x = 40; x < 1040; x += 2) {
            const i = (y * canvas.width + x) * 4;
            const [red = 0, green = 0, blue = 0] = data.subarray(i, i + 3);
            if (red < 70) words.played++;
            else if (red - green > 70 && red - blue > 100) words.now++;
            else if (Math.abs(red - 0x8d) < 14 && Math.abs(blue - 0x75) < 14) words.ahead++;
            else if (near(x, y, [0xff, 0xfd, 0xf8])) words.paper++;
          }
        return {
          ...words,
          corners: [
            [4, 4],
            [1075, 4],
            [4, 1075],
            [1075, 1075],
            [40, 40],
          ].map(([x, y]) => near(x as number, y as number, [0xe6, 0xd6, 0xc1])),
          bare: [
            [4, 4],
            [1075, 1075],
          ].every(([x, y]) => near(x as number, y as number, [0xff, 0xfd, 0xf8])),
          inside: near(540, 52, [0xff, 0xfd, 0xf8]) && near(60, 540, [0xff, 0xfd, 0xf8]),
        };
      };
      const moments = [await at(0), await at(1.2), await at(3), await at(4.4)];
      const sound = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(
        await (await fetch(v.src)).arrayBuffer(),
      );
      const breath = sound.getChannelData(0).subarray(1.8 * 48_000, 2.2 * 48_000);
      return {
        moments,
        breath: Math.sqrt(breath.reduce((sum, x) => sum + x * x, 0) / breath.length),
      };
    });
  await make.click();
  await expect(video).toBeVisible({ timeout: 30_000 });
  const plain = await look();
  const [start, early, late, end] = plain.moments;
  if (!start || !early || !late || !end) throw new Error('no pictures');
  // Before the voice, all of it still to come. Then the word recited now, in the accent, and more and
  // more of the Ayah in the text's full colour.
  expect(start.played + start.now).toBeLessThan(20);
  expect(start.ahead).toBeGreaterThan(400);
  for (const moment of [early, late]) expect(moment.now).toBeGreaterThan(100);
  expect(early.ahead).toBeLessThan(start.ahead);
  expect(late.ahead).toBeLessThan(early.ahead);
  expect(late.played).toBeGreaterThan(early.played + 200);
  // At the end, the whole Ayah recited and no word being recited.
  // (The soft edges of dark letters are grey too: a few points of the count.)
  expect(end.now).toBeLessThan(20);
  expect(end.ahead).toBeLessThan(start.ahead * 0.1);
  expect(end.played).toBeGreaterThan(late.played);
  // Nothing is ever drawn behind a word: there is as much bare paper at every moment.
  const papers = plain.moments.map(({ paper }) => paper);
  expect(Math.min(...papers)).toBeGreaterThan(Math.max(...papers) * 0.98);
  // Round corners in the file itself: the surround outside them, the card's paper inside.
  for (const moment of plain.moments) {
    expect(moment.corners).toEqual([true, true, true, true, true]);
    expect(moment.inside).toBe(true);
  }
  expect(plain.breath).toBeLessThan(0.002);

  // Rain under it: heard in the breath, quieter than the voice. Any change makes another video.
  await dialog.locator('[data-sound-bed] summary').click();
  const listen = dialog.getByRole('button', { name: 'Listen with the recitation' });
  await expect(listen).toBeDisabled();
  await dialog.getByRole('switch', { name: 'Rain' }).click();
  await expect(video).toHaveCount(0);
  await dialog.getByRole('slider', { name: 'Rain: volume' }).fill('80');
  await listen.click();
  const stop = dialog.locator('[data-sound-bed]').getByRole('button', { name: 'Stop' });
  await expect(stop).toBeVisible();
  await stop.click();
  await expect(listen).toBeEnabled();
  // And without its frame: the card fills the picture.
  await dialog.getByRole('switch', { name: 'Rounded frame' }).click();
  await make.click();
  await expect(video).toBeVisible({ timeout: 30_000 });
  const rained = await look();
  for (const moment of rained.moments) {
    expect([moment.bare, moment.inside]).toEqual([true, true]);
    expect(moment.corners).toEqual([false, false, false, false, false]);
  }
  expect(rained.breath).toBeGreaterThan(0.004);
  expect(rained.breath).toBeLessThan((9000 / 32768 / Math.SQRT2) * 0.5);
  expect(
    problems.filter((problem) => !/ERR_FAILED|word-timings|status of 404/.test(problem)),
  ).toEqual([]);
});

test('a browser that can make no video says so, and offers no button', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await savePreferences(context, { translation: null, ayahDisplay: 'lines' });
  await context.addInitScript(() => {
    Reflect.deleteProperty(window, 'VideoEncoder');
    Reflect.deleteProperty(window, 'MediaRecorder');
  });
  const { dialog } = await openShare(page, 112, 2);
  await chooseKind(page, 'video');
  await expect(dialog).toContainText("This browser can't make videos.");
  await expect(dialog.getByRole('button', { name: 'Make the video' })).toHaveCount(0);
});

for (const [locale, colorScheme] of [
  ['en', 'light'],
  ['ar', 'dark'],
] as const) {
  test(`the share dialog (${locale}, ${colorScheme}): no axe violations, and it fits a phone`, async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await page.emulateMedia({ colorScheme });
    await savePreferences(context, { translation: null, ayahDisplay: 'lines' });
    const { dialog } = await openShare(page, 112, 2, locale);
    for (const kind of ['text', 'photo', 'video'] as const) {
      await chooseKind(page, kind, locale);
      if (kind === 'photo') await expect(page.locator('[data-share-photo]')).toBeVisible();
      if (kind === 'video') await expect(dialog.locator('img[alt]').first()).toBeVisible();
      await expectNoAxeViolations(page);
    }
    await page.setViewportSize({ width: 390, height: 780 });
    const box = await dialog.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
}
