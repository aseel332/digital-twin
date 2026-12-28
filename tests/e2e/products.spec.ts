import type { Page } from '@playwright/test';
import { averageColour, expect, greenPixels, openPage, SMALL, takePicture, test } from './app.ts';

const details = (page: Page) => page.locator('#details');

test('shows the data of a product that is clicked', async ({ page }, info) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?camera=shelves&quality=low');
  await expect(details(page)).toBeHidden();

  // The red box of noodles, left of the middle.
  await page.mouse.click(162, 166);
  await expect(details(page).locator('h2')).toHaveText('Khastora Hakka Noodles');
  await expect(details(page)).toContainText(/L0-A1-002-04-B, item \d+/);
  await expect(details(page)).toContainText('Pinch the front and back, 60 mm apart');
  await info.attach('selected', { body: await page.screenshot(), contentType: 'image/png' });

  // The post between two racks is not a product.
  await page.mouse.click(343, 200);
  await expect(details(page)).toBeHidden();
});

test('shows how to hold a soft packet that is clicked', async ({ page }, info) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?camera=packets&quality=low');

  // The blue bag that leans back, below the middle on the left.
  await page.mouse.click(138, 282);
  await expect(details(page).locator('h2')).toHaveText('Chatpatika Magic Masala Chips');
  await expect(details(page)).toContainText(/L0-A1-005-03-[ABC], item \d+/);
  await expect(details(page)).toContainText('Suction on the front');
  await expect(details(page)).toContainText('Pinch the seal');
  await info.attach('selected', { body: await page.screenshot(), contentType: 'image/png' });
});

test('shows what a carton holds when it is clicked', async ({ page }, info) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?camera=photo&quality=low');

  // The stack of cartons on the right side of the aisle.
  await page.mouse.click(444, 250);
  await expect(details(page).locator('h2')).toHaveText('Large carton');
  await expect(details(page)).toContainText('4 × Annavik Chakki Fresh Atta');
  await expect(details(page)).toContainText('Two hands on the sides, 450 mm apart');
  await info.attach('selected', { body: await page.screenshot(), contentType: 'image/png' });
});

test('shows how to lift a case of water, and the pallet below it', async ({ page }, info) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?camera=bulky&quality=low');

  // The stack of small bottles, on the nearest pallet on the left.
  await page.mouse.click(225, 245);
  await expect(details(page).locator('h2')).toHaveText('Jharnova Drinking Water Case');
  await expect(details(page)).toContainText(/L0-B1-004-01-B, item \d+/);
  await expect(details(page)).toContainText('24 × Jharnova Drinking Water, 500 ml');
  await expect(details(page)).toContainText('Two hands on the sides, 384 mm apart');
  await info.attach('selected', { body: await page.screenshot(), contentType: 'image/png' });

  // The front edge of the pallet with water jars, on the right.
  await page.mouse.click(400, 310);
  await expect(details(page).locator('h2')).toHaveText('Wooden pallet, long side forward');
});

test('opens a task with its goal, and marks the place to pick from', async ({ page }, info) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?scene=shelf-picking&quality=low');
  await expect(page.locator('#place')).toHaveText('Shelf picking');
  await expect(page.locator('#scene-picker')).toHaveValue('shelf-picking');
  await expect(page.locator('#goal')).toContainText('2 packets of urad dal');

  // The green outline is around the marked place, left of the middle of the shelf.
  const picture = await takePicture(page, info, 'task');
  expect(await greenPixels(page, picture, { x: 0.4, y: 0.25, width: 0.2, height: 0.3 })).toBeGreaterThan(100);
});

test('selects what is in the middle of the picture while walking', async ({ page }) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?scene=A1-002&quality=low');
  // The view turns by how far the mouse moves. Started with a key, that doesn't depend on where the button is.
  await page.mouse.move(320, 180);
  await page.locator('#start').press('Enter');
  await expect(page.locator('#aim')).toBeVisible();
  await expect(details(page)).toBeHidden();

  // Look up and a little to the left, at the middle of a red box of noodles.
  await page.mouse.move(280, 124, { steps: 4 });
  await page.mouse.down();
  await page.mouse.up();
  await expect(details(page).locator('h2')).toHaveText('Khastora Hakka Noodles');
});

test('fills the shelves differently for another seed', async ({ page }, info) => {
  await page.setViewportSize(SMALL);
  const shelves = { x: 0.35, y: 0.1, width: 0.3, height: 0.8 };
  const colour = async (seed: number) => {
    await openPage(page, `/?scene=A1-002&quality=low&seed=${seed}`);
    return averageColour(page, await takePicture(page, info, `seed ${seed}`), shelves);
  };
  const first = await colour(1);
  expect(await colour(1)).toEqual(first);
  expect(await colour(2)).not.toEqual(first);
});
