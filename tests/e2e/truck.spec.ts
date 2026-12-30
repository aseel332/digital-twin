import { expect, greenPixels, openPage, SMALL, takePicture, test } from './app.ts';

test('loads the truck differently from the menu, and opens a parcel by itself', async ({ page }, info) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?scene=truck&quality=low');
  await expect(page.locator('#place')).toHaveText('Truck');
  await expect(page.locator('#load-picker')).toHaveValue('mixed');
  await takePicture(page, info, 'mixed');

  await page.locator('#load-picker').selectOption('tidy');
  await expect(page).toHaveURL(/scene=truck.*load=tidy/);
  await expect(page.locator('#fps')).toHaveText(/^\d+$/);
  await takePicture(page, info, 'tidy');

  // A tidy truck has crates everywhere, so there is one in the middle of the picture.
  await page.locator('#start').click();
  await expect(page.locator('#menu')).toBeHidden();
  await page.mouse.down();
  await page.mouse.up();
  const link = page.locator('#open-container');
  await expect(link).toHaveText(/^Open crate-\d+ by itself \(O\)$/);
  await info.attach('selected', { body: await page.screenshot(), contentType: 'image/png' });
  const crate = /crate-\d+/.exec((await link.textContent())!)![0];

  await page.keyboard.press('KeyO');
  await expect(page).toHaveURL(new RegExp(`scene=${crate}\\b.*load=tidy|load=tidy.*scene=${crate}\\b`));
  await expect(page.locator('#scene-picker')).toHaveValue(crate);
  await expect(page.locator('#place')).toHaveText('Crate');
  await expect(page.locator('#fps')).toHaveText(/^\d+$/);
  await takePicture(page, info, 'crate');

  // It has a front again, so it can be looked into from above.
  await page.locator('#start').click();
  await expect(page.locator('#menu')).toBeHidden();
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator('#details')).toContainText('Weight');
  await expect(page.locator('#open-container')).toBeHidden();
});

test('opens a loaded trolley by itself, and tells what is on it', async ({ page }, info) => {
  await openPage(page, '/?scene=trolley-1&quality=low');
  await expect(page.locator('#place')).toHaveText('Platform trolley');
  await takePicture(page, info, 'trolley');

  // Started with a key, the view doesn't depend on where the button is.
  await page.mouse.move(640, 300);
  await page.locator('#start').press('Enter');
  await expect(page.locator('#menu')).toBeHidden();
  const click = async (): Promise<void> => {
    await page.mouse.down();
    await page.mouse.up();
  };
  await page.mouse.move(640, 360);
  await click();
  await expect(page.locator('#details')).toContainText('Rests on');
  const link = page.locator('#open-container');
  await expect(link).toHaveText(/^Open trolley-1-[a-z-]+-\d+ by itself \(O\)$/);
  // Looking up and to the left, there is nothing to select or to open.
  await page.mouse.move(5, 5, { steps: 12 });
  await click();
  await expect(page.locator('#details')).toBeHidden();
  await page.keyboard.press('KeyO');
  await expect(link).toHaveCount(0);

  await page.mouse.move(640, 360, { steps: 12 });
  await click();
  await expect(link).toBeVisible();
  // Ctrl+O is for the browser.
  await page.keyboard.press('Control+KeyO');
  await expect(page).toHaveURL(/scene=trolley-1&/);

  await page.keyboard.press('KeyO');
  await expect(page).toHaveURL(/scene=trolley-1-[a-z-]+-\d+/);
});

test('marks the parcel to bring out of a truck, and the bottles to move to another crate', async ({ page }, info) => {
  await page.setViewportSize(SMALL);
  await openPage(page, '/?scene=truck-unloading&quality=low');
  await expect(page.locator('#goal')).toContainText('marked carton of chocolate wafer rolls');
  await expect(page.locator('#load-picker')).toHaveValue('shifted');
  await expect(page.locator('#load-picker')).toBeDisabled();
  // On a crate on the left, below another carton, a milk crate and an insulated box.
  expect(await greenPixels(page, await takePicture(page, info, 'unloading'), { x: 0.27, y: 0.46, width: 0.17, height: 0.17 })).toBeGreaterThan(80);

  await openPage(page, '/?scene=crate-unpacking&quality=low');
  await expect(page.locator('#goal')).toContainText('4 marked bottles of green chilli sauce');
  const picture = await takePicture(page, info, 'unpacking');
  // In the full crate on the left, and nothing in the empty one.
  expect(await greenPixels(page, picture, { x: 0.2, y: 0.2, width: 0.27, height: 0.6 })).toBeGreaterThan(80);
  expect(await greenPixels(page, picture, { x: 0.53, y: 0.2, width: 0.27, height: 0.6 })).toBe(0);
});
