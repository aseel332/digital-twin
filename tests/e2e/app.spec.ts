import type { Page } from '@playwright/test';
import { expect, openPage, test } from './app.ts';

/** The building without racks, which opens faster. Most tests here don't need them. */
const EMPTY = '/?empty';

const readX = async (page: Page): Promise<number> => Number(await page.locator('#pos-x').textContent());
const readY = async (page: Page): Promise<number> => Number(await page.locator('#pos-y').textContent());

test('opens just inside the truck door', async ({ page }, info) => {
  await openPage(page, '/');
  await expect(page.locator('#start')).toBeVisible();
  await expect(page.locator('#error')).toBeHidden();
  await expect(page.locator('#goal')).toBeHidden();
  await expect(page.locator('#pos-x')).toHaveText('1.0');
  await expect(page.locator('#pos-y')).toHaveText('7.3');
  await expect(page.locator('#place')).toHaveText('Receiving + QC');
  await info.attach('start', { body: await page.screenshot(), contentType: 'image/png' });
});

test('walks into the store and stops when the key is released', async ({ page }, info) => {
  await openPage(page, EMPTY);
  await page.locator('#start').click();
  await expect(page.locator('#start')).toBeHidden();

  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await expect.poll(() => readX(page)).toBeGreaterThan(2);
  await page.keyboard.up('KeyW');
  const released = await readX(page);
  await info.attach('walking', { body: await page.screenshot(), contentType: 'image/png' });

  // Slowing down takes a few frames, and a busy computer draws those late.
  const moved = async (): Promise<number> => {
    const before = await readX(page);
    await page.waitForTimeout(500);
    return (await readX(page)) - before;
  };
  await expect.poll(moved).toBe(0);
  expect((await readX(page)) - released).toBeLessThan(1);
});

test('ignores movement keys until started', async ({ page }) => {
  await openPage(page, EMPTY);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyW');
  expect(await readX(page)).toBe(1);
});

test('turns with the mouse', async ({ page }) => {
  await openPage(page, EMPTY);
  await page.locator('#start').click();
  await expect(page.locator('#start')).toBeHidden();

  // Turning right from the truck door points the walker towards larger y.
  await page.mouse.move(640, 360);
  await page.mouse.move(1240, 360, { steps: 10 });
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await expect.poll(() => readY(page)).toBeGreaterThan(8);
  await page.keyboard.up('KeyW');
});

test('shows the start screen again when the mouse is released', async ({ page }) => {
  await openPage(page, EMPTY);
  await page.locator('#start').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(() => document.exitPointerLock());
  await expect(page.locator('#start')).toBeVisible();
});

test('stops at a wall', async ({ page }) => {
  await openPage(page, EMPTY);
  await page.locator('#start').click();
  await expect(page.locator('#start')).toBeHidden();

  // Stepping left from the truck door leads to the returns room wall at y = 4.05.
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyA');
  await expect(page.locator('#pos-y')).toHaveText('4.3');
  await page.waitForTimeout(500);
  await expect(page.locator('#pos-y')).toHaveText('4.3');
  await page.keyboard.up('KeyA');
  await page.keyboard.up('ShiftLeft');
});

test('opens a single object from the address', async ({ page }, info) => {
  await openPage(page, '/?scene=truck');
  await expect(page.locator('#place')).toHaveText('Truck');
  await expect(page.locator('#scene-picker')).toHaveValue('truck');
  await info.attach('truck', { body: await page.screenshot(), contentType: 'image/png' });
});

test('opens a zone from the menu', async ({ page }) => {
  await openPage(page, EMPTY);
  await page.locator('#scene-picker').selectOption('packing');
  await expect(page).toHaveURL(/scene=packing/);
  await expect(page.locator('#place')).toHaveText('Packing');
});

test('opens the whole store when the address is wrong', async ({ page }) => {
  await openPage(page, `${EMPTY}&scene=nowhere`);
  await expect(page.locator('#place')).toHaveText('Receiving + QC');
  await expect(page.locator('#scene-picker')).toHaveValue('store');
});

test('asks for another click when the browser refuses the mouse', async ({ page, problems }) => {
  await openPage(page, EMPTY);
  await page.evaluate(() => {
    const original = HTMLElement.prototype.requestPointerLock;
    HTMLElement.prototype.requestPointerLock = function refuseOnce() {
      HTMLElement.prototype.requestPointerLock = original;
      document.dispatchEvent(new Event('pointerlockerror'));
      return Promise.reject(new Error('Too soon after Esc'));
    };
  });
  await page.locator('#start').click();
  await expect(page.locator('#retry')).toBeVisible();
  // Three.js logs the refusal itself. Nothing else should go wrong.
  expect(problems.splice(0)).toEqual(['THREE.PointerLockControls: Unable to use Pointer Lock API']);

  await page.locator('#start').click();
  await expect(page.locator('#menu')).toBeHidden();
});

test('corrects the menu when the browser restores an old choice', async ({ page }) => {
  await openPage(page, EMPTY);
  const picker = page.locator('#scene-picker');
  await picker.evaluate((select: HTMLSelectElement) => {
    select.value = 'packing';
    window.dispatchEvent(new Event('pageshow'));
  });
  await expect(picker).toHaveValue('store');
});
