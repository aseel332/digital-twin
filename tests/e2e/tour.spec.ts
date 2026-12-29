import { TOUR } from '../../src/player/tour.ts';
import { averageColour, brightness, expect, greenPixels, openPage, SMALL, takePicture, test } from './app.ts';

/** Drawing takes most of the time, so not every stop gets a picture. These are in the most different light. */
const PICTURED = ['yard', 'aisle', 'freezer', 'packing', 'street'];

test('shows every stop of the tour, from the truck to the riders', async ({ page }, info) => {
  // The whole store with fifteen stops takes a while without a graphics card.
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 180 });
  await openPage(page, '/?tour&quality=low');
  await expect(page.locator('#menu')).toBeHidden();
  // Nothing moves on by itself while the test looks around.
  await page.keyboard.press('Space');
  await expect(page.locator('#tour-pause')).toHaveText('Go on');

  for (const [i, { id, title, at }] of TOUR.entries()) {
    await expect(page.locator('#tour-step')).toHaveText(`Stop ${i + 1} of ${TOUR.length}`);
    await expect(page.locator('#tour-title')).toHaveText(title);
    await expect(page.locator('#pos-x')).toHaveText(at.x.toFixed(1));
    if (PICTURED.includes(id)) {
      const light = brightness(await averageColour(page, await takePicture(page, info, id)));
      expect(light, id).toBeGreaterThan(0.2);
      expect(light, id).toBeLessThan(0.9);
    }
    // The buttons lie on top of each other in such a small window, so this uses the keys.
    if (i < TOUR.length - 1) await page.keyboard.press('ArrowRight');
  }

  await expect(page.locator('#place')).toHaveText(/street/i);
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#tour-title')).toHaveText(TOUR.at(-2)!.title);
});

test('starts the tour from the menu, walks to the next stop by itself, and leaves again', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(SMALL);
  await openPage(page, '/?quality=low&empty');
  await page.locator('#take-tour').click();
  await expect(page).toHaveURL(/\?quality=low&empty=&tour=on$/);
  await page.locator('#tour-next').click();
  await expect(page.locator('#tour-step')).toHaveText(/^Stop 2 /);
  const startsAt = TOUR[1]!.at.y;
  await expect(page.locator('#pos-y')).toHaveText(startsAt.toFixed(1));
  // It has read out its text, and is on its way to the returns room.
  await expect(page.locator('#tour-step')).toHaveText(/^Stop 3 /, { timeout: 60_000 });
  await expect.poll(async () => Number(await page.locator('#pos-y').textContent()), { timeout: 60_000 }).toBeLessThan(startsAt - 1);

  await page.locator('#leave-camera').click();
  await expect(page).toHaveURL(/\?quality=low&empty=$/);
  await expect(page.locator('#start')).toBeEnabled();
  await expect(page.locator('#tour')).toBeHidden();
});

test('looks through a security camera', async ({ page }, info) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?quality=low&empty');
  await page.locator('#camera-picker').selectOption('cctv-yard');
  await expect(page.locator('#place')).toHaveText('Camera: Truck yard CCTV');
  const light = brightness(await averageColour(page, await takePicture(page, info, 'yard')));
  expect(light).toBeGreaterThan(0.25);
  expect(light).toBeLessThan(0.9);
});

test('changes the quality from the menu', async ({ page }) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?scene=A1-002&quality=medium');
  await expect(page.locator('#quality-picker')).toHaveValue('medium');
  await page.locator('#quality-picker').selectOption('low');
  await expect(page).toHaveURL(/\?scene=A1-002&quality=low$/);
  await expect(page.locator('#quality-picker')).toHaveValue('low');
});

test('opens the scene for restocking a shelf, with its place marked', async ({ page }, info) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?scene=shelf-restocking&quality=low');
  await expect(page.locator('#goal')).toContainText('noodles');
  const shelf = await takePicture(page, info, 'restocking');
  expect(await greenPixels(page, shelf)).toBeGreaterThan(100);
});
