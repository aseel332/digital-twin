import { STORE_LAYOUT } from '../../src/layout/store-layout.ts';
import { averageColour, brightness, expect, openPage, test } from './app.ts';

for (const { id, name } of STORE_LAYOUT.cameras) {
  test(`shows a lit store from the ${id} camera`, async ({ page }, info) => {
    await openPage(page, `/?camera=${id}`);
    await expect(page.locator('#place')).toHaveText(`Camera: ${name}`);
    await expect(page.locator('#menu')).toBeHidden();

    const picture = await page.locator('#view').screenshot();
    await info.attach(id, { body: picture, contentType: 'image/png' });
    const light = brightness(await averageColour(page, picture));
    expect(light).toBeGreaterThan(0.25);
    expect(light).toBeLessThan(0.9);
  });
}

test('lights the store from its tubes', async ({ page }, info) => {
  // Working out real lighting is slow without a graphics card.
  test.setTimeout(120_000);
  await openPage(page, '/?camera=receiving&quality=medium&empty', 90_000);
  const picture = await page.locator('#view').screenshot();
  await info.attach('medium', { body: picture, contentType: 'image/png' });

  // The wall under the light is brighter than the same wall further along.
  const underLight = await averageColour(page, picture, { x: 0.22, y: 0.25, width: 0.1, height: 0.08 });
  const farWall = await averageColour(page, picture, { x: 0.8, y: 0.5, width: 0.1, height: 0.08 });
  expect(brightness(farWall)).toBeGreaterThan(0.3);
  expect(brightness(underLight)).toBeGreaterThan(brightness(farWall) + 0.05);
});

test('can show the building without the racks', async ({ page }, info) => {
  const blueness = async (address: string): Promise<number> => {
    await openPage(page, address);
    const picture = await page.locator('#view').screenshot();
    await info.attach(address, { body: picture, contentType: 'image/png' });
    const [red, , blue] = await averageColour(page, picture);
    return blue - red;
  };
  expect(await blueness('/?camera=aisle&quality=low')).toBeGreaterThan(0.15);
  expect(await blueness('/?camera=aisle&quality=low&empty')).toBeLessThan(0.05);
});

test('switches between walking and a camera, keeping the settings', async ({ page }) => {
  await openPage(page, '/?quality=low');
  await page.locator('#camera-picker').selectOption('corridor');
  await expect(page).toHaveURL(/\?quality=low&camera=corridor$/);
  await expect(page.locator('#place')).toHaveText('Camera: Corridor');

  await page.locator('#leave-camera').click();
  await expect(page).toHaveURL(/\?quality=low$/);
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
