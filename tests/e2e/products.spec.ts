import type { Page } from '@playwright/test';
import { averageColour, expect, openPage, SMALL, takePicture, test } from './app.ts';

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

test('selects what is in the middle of the picture while walking', async ({ page }) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?scene=A1-002&quality=low');
  await page.locator('#start').click();
  await expect(page.locator('#aim')).toBeVisible();
  await expect(details(page)).toBeHidden();

  // Look up and a little to the left, at the red boxes of noodles.
  await page.mouse.move(320, 180);
  await page.mouse.move(280, 62, { steps: 4 });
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
