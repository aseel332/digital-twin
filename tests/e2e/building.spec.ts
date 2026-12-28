import { STORE_LAYOUT } from '../../src/layout/store-layout.ts';
import { averageColour, brightness, expect, openPage, SMALL, takePicture, test } from './app.ts';

/** Left out to save time, because other cameras show almost the same. */
const ALIKE = ['aisle-2', 'aisle-3', 'checking', 'trolleys', 'staff-notices', 'packing-station', 'pigeonholes', 'riders-side', 'rider-door'];
const CAMERAS = STORE_LAYOUT.cameras.filter(({ id }) => !ALIKE.includes(id));

for (const { id, name } of CAMERAS) {
  test(`shows a lit store from the ${id} camera`, async ({ page }, info) => {
    await page.setViewportSize(SMALL);
    await openPage(page, `/?camera=${id}`);
    await expect(page.locator('#place')).toHaveText(`Camera: ${name}`);
    await expect(page.locator('#menu')).toBeHidden();

    const picture = await takePicture(page, info, id);
    const light = brightness(await averageColour(page, picture));
    expect(light).toBeGreaterThan(0.25);
    expect(light).toBeLessThan(0.9);
  });
}

test('lights the store from its tubes', async ({ page }, info) => {
  // Without a graphics card, measuring the light takes a while and large pictures take even longer.
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 180 });
  await openPage(page, '/?camera=receiving&quality=medium&empty', 90_000);
  const picture = await takePicture(page, info, 'medium');

  // The wall under the light is brighter than the same wall further along.
  const underLight = await averageColour(page, picture, { x: 0.22, y: 0.25, width: 0.1, height: 0.08 });
  const farWall = await averageColour(page, picture, { x: 0.8, y: 0.5, width: 0.1, height: 0.08 });
  expect(brightness(farWall)).toBeGreaterThan(0.3);
  expect(brightness(underLight)).toBeGreaterThan(brightness(farWall) + 0.05);
});

test('switches between walking and a camera, keeping the settings', async ({ page }) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?quality=low&empty');
  await page.locator('#camera-picker').selectOption('corridor');
  await expect(page).toHaveURL(/\?quality=low&empty=&camera=corridor$/);
  await expect(page.locator('#place')).toHaveText('Camera: Corridor');

  await page.locator('#leave-camera').click();
  await expect(page).toHaveURL(/\?quality=low&empty=$/);
  await expect(page.locator('#start')).toBeEnabled();
  await expect(page.locator('#leave-camera')).toBeHidden();
});

test('says so when nothing can be drawn', async ({ page, problems }) => {
  // This is what happens when something else has already taken the canvas.
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/');
  await expect(page.locator('#error')).toBeVisible();
  expect(problems.splice(0).length).toBeGreaterThan(0);
});
