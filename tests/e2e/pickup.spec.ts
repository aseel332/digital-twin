import { expect, greenPixels, openPage, SMALL, takePicture, test } from './app.ts';

test('marks the crate to pack and the pigeonhole for the bag, and tells what is in both', async ({ page }, info) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?scene=bagging&quality=low');
  await expect(page.locator('#goal')).toContainText('order 7462');
  const table = await takePicture(page, info, 'bagging');
  expect(await greenPixels(page, table, { x: 0.2, y: 0.05, width: 0.3, height: 0.45 })).toBeGreaterThan(100);

  await openPage(page, '/?scene=pigeonhole-drop-off&quality=low');
  await expect(page.locator('#goal')).toContainText('order 7460');
  const rack = await takePicture(page, info, 'pigeonholes');
  expect(await greenPixels(page, rack, { x: 0.3, y: 0.35, width: 0.2, height: 0.3 })).toBeGreaterThan(60);
});

test('shows the order in a bag that is clicked', async ({ page }, info) => {
  await openPage(page, '/?scene=bag-7421&quality=low');
  await page.locator('#start').click();
  await expect(page.locator('#menu')).toBeHidden();
  await page.mouse.down();
  await page.mouse.up();
  const details = page.locator('#details');
  await expect(details).toContainText('Order 7421');
  await expect(details).toContainText('pigeonhole P-024');
  await info.attach('bag', { body: await page.screenshot(), contentType: 'image/png' });
});
