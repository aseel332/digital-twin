import { expect, test as base, type Page } from '@playwright/test';

/** Opens the app, and fails any test during which the browser reports an error. */
const test = base.extend<{ app: void }>({
  app: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(message.text());
      });
      await page.goto('/');
      await expect(page.locator('#fps')).toHaveText(/^\d+$/);
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

const readX = async (page: Page): Promise<number> => Number(await page.locator('#pos-x').textContent());
const readY = async (page: Page): Promise<number> => Number(await page.locator('#pos-y').textContent());

test('opens just inside the truck door', async ({ page }, info) => {
  await expect(page.locator('#start')).toBeVisible();
  await expect(page.locator('#error')).toBeHidden();
  await expect(page.locator('#pos-x')).toHaveText('1.0');
  await expect(page.locator('#pos-y')).toHaveText('7.3');
  await info.attach('start', { body: await page.screenshot(), contentType: 'image/png' });
});

test('walks into the store and stops when the key is released', async ({ page }, info) => {
  await page.locator('#start').click();
  await expect(page.locator('#start')).toBeHidden();

  await page.keyboard.down('KeyW');
  await expect.poll(() => readX(page)).toBeGreaterThan(2);
  await page.keyboard.up('KeyW');
  await info.attach('walking', { body: await page.screenshot(), contentType: 'image/png' });

  await page.waitForTimeout(500);
  const stopped = await readX(page);
  await page.waitForTimeout(500);
  expect(await readX(page)).toBe(stopped);
});

test('ignores movement keys until started', async ({ page }) => {
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyW');
  expect(await readX(page)).toBe(1);
});

test('turns with the mouse', async ({ page }) => {
  await page.locator('#start').click();
  await expect(page.locator('#start')).toBeHidden();

  // Turning right from the truck door points the walker towards larger y.
  await page.mouse.move(640, 360);
  await page.mouse.move(1240, 360, { steps: 10 });
  await page.keyboard.down('KeyW');
  await expect.poll(() => readY(page)).toBeGreaterThan(8);
  await page.keyboard.up('KeyW');
});

test('shows the start screen again when the mouse is released', async ({ page }) => {
  await page.locator('#start').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(() => document.exitPointerLock());
  await expect(page.locator('#start')).toBeVisible();
});
