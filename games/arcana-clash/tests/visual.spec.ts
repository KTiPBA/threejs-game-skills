import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

type CanvasSample = {
  ok: boolean;
  reason: string;
  variance?: number;
  colorBuckets?: number;
};

async function sampleCanvas(page: Page): Promise<CanvasSample> {
  const canvas = page.locator('#game-canvas');
  const box = await canvas.boundingBox();
  if (!box || box.width < 32 || box.height < 32) {
    return { ok: false, reason: 'canvas-too-small' };
  }

  const buffer = await canvas.screenshot();
  const png = PNG.sync.read(buffer);
  let min = 255;
  let max = 0;
  let alphaPixels = 0;
  const buckets = new Set<string>();
  const stride = Math.max(1, Math.floor((png.width * png.height) / 4096));

  for (let pixel = 0; pixel < png.width * png.height; pixel += stride) {
    const offset = pixel * 4;
    const r = png.data[offset];
    const g = png.data[offset + 1];
    const b = png.data[offset + 2];
    const a = png.data[offset + 3];
    min = Math.min(min, r, g, b);
    max = Math.max(max, r, g, b);
    if (a > 0) alphaPixels += 1;
    buckets.add(`${r >> 4},${g >> 4},${b >> 4},${a >> 6}`);
  }

  const variance = max - min;
  return {
    ok: alphaPixels > 256 && (variance > 8 || buckets.size > 3),
    reason: 'sampled',
    variance,
    colorBuckets: buckets.size,
  };
}

const diag = (page: Page) => page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__!);

test('starts a duel and casts cards through real input', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 3);
  const sample = await sampleCanvas(page);
  expect(sample, JSON.stringify(sample)).toMatchObject({ ok: true });

  await page.getByRole('button', { name: 'เริ่มดวล' }).click();
  await expect.poll(async () => (await diag(page)).phase, { timeout: 40_000 }).toBe('duel');
  // Pick an affordable card, then cast it with a tap on touch devices and a key on desktop.
  await expect.poll(async () => (await diag(page)).player.mana, { timeout: 20_000 }).toBeGreaterThan(5);
  const before = await diag(page);
  expect(before.player.hand.every(Boolean)).toBe(true);
  if (testInfo.project.name.includes('mobile')) await page.touchscreen.tap(before.handPoints[2].x, before.handPoints[2].y);
  else await page.keyboard.press('Digit3');
  await expect.poll(async () => { const d = await diag(page); return d.player.hand[2] !== before.player.hand[2]; }, { timeout: 10_000 }).toBe(true);

  await page.getByRole('button', { name: 'หยุดเกม' }).click();
  await expect(page.getByRole('button', { name: 'ดวลต่อ' })).toBeVisible();
  const paused = (await diag(page)).elapsed;
  await page.waitForTimeout(400);
  expect((await diag(page)).elapsed).toBe(paused);
  await page.getByRole('button', { name: 'ดวลต่อ' }).click();
  await expect.poll(async () => (await diag(page)).elapsed).toBeGreaterThan(paused);
  await testInfo.attach('duel', { body: await page.screenshot(), contentType: 'image/png' });
  expect(errors).toEqual([]);
});
