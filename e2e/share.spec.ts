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

test('as a picture: drawn in each shape, light or dark, and saved as a PNG', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  await savePreferences(context, { translation: null, ayahDisplay: 'lines' });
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
  expect(problems).toEqual([]);
});

test("as a video: the chosen reciter's own cut of these Ayahs, made in the browser, with its limits said", async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  const sent = await mockMp3(context);
  await savePreferences(context, { translation: null, ayahDisplay: 'lines' });
  const { dialog } = await openShare(page, 112, 2);
  await dialog.getByLabel('To Ayah').selectOption('3');
  await chooseKind(page, 'video');
  await expect(dialog).toContainText('Mishary Alafasi');
  await expect(dialog).toContainText('nothing is uploaded. Up to 3 minutes.');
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
  // Only those seconds of the recording were asked for, not the whole Surah.
  expect(sent.reduce((sum, n) => sum + n, 0)).toBeLessThan(200_000);
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/\.(mp4|webm)$/);
  expect(problems).toEqual([]);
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
