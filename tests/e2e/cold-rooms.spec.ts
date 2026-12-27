import { averageColour, brightness, expect, openPage, readPixels, SMALL, takePicture, test } from './app.ts';

test('shows how to hold a loose vegetable that is clicked', async ({ page }, info) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?camera=vegetables&quality=low');
  const details = page.locator('#details');

  // The bin of yellow capsicums, below the middle on the right.
  await page.mouse.click(500, 312);
  await expect(details.locator('h2')).toHaveText('Khetora Yellow Capsicum');
  await expect(details).toContainText(/L0-FV-003-02-C, item \d+/);
  await expect(details).toContainText('In its middle');
  await expect(details).toContainText(/Pinch the (sides|front and back), \d+ mm apart/);
  await info.attach('selected', { body: await page.screenshot(), contentType: 'image/png' });
});

test('opens the produce room for cold room picking, with the bin to pick from marked', async ({ page }, info) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?scene=cold-room-picking&quality=low');
  await expect(page.locator('#place')).toHaveText('Produce cold room');
  await expect(page.locator('#scene-picker')).toHaveValue('cold-room-picking');
  await expect(page.locator('#goal')).toContainText('6 loose tomatoes');

  // Counts the pixels of the green outline, right of the middle.
  const picture = await takePicture(page, info, 'task');
  const { data } = await readPixels(page, picture, { x: 0.6, y: 0.42, width: 0.14, height: 0.2 });
  let green = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 1]! > 170 && data[i]! < 140 && data[i + 2]! < 170) green++;
  expect(green).toBeGreaterThan(60);
});

test('draws ice, mist and reflections within the limits of every graphics card', async ({ page }, info) => {
  test.skip(!!process.env.CI, 'Measuring the light of the whole store takes minutes without a graphics card');
  test.setTimeout(60_000);
  await page.setViewportSize(SMALL);
  // Any material with too many pictures would report an error, and fail this test.
  await openPage(page, '/?camera=freezer&quality=medium', 45_000);
  const picture = await takePicture(page, info, 'freezer');
  const [wall, [red, , blue]] = [
    await averageColour(page, picture, { x: 0.3, y: 0.43, width: 0.4, height: 0.05 }),
    await averageColour(page, picture, { x: 0.32, y: 0.6, width: 0.1, height: 0.02 }),
  ];
  expect(brightness(wall)).toBeGreaterThan(0.4);
  // The blue bins below the cooling unit.
  expect(blue).toBeGreaterThan(red + 0.15);
});
