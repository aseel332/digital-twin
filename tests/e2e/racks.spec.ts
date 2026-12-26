import { BinaryBitmap, DecodeHintType, HybridBinarizer, QRCodeReader, RGBLuminanceSource } from '@zxing/library';
import { averageColour, expect, openPage, readPixels, SMALL, takePicture, test } from './app.ts';

test('shows a label that scans', async ({ page }, info) => {
  // As sharp as a full HD camera held 20 cm from the shelf, but showing only the middle of its picture.
  await page.setViewportSize({ width: 960, height: 540 });
  await openPage(page, '/?camera=label');
  const picture = await takePicture(page, info, 'label');

  const { width, height, data } = await readPixels(page, picture, { x: 0.2, y: 0.3, width: 0.6, height: 0.4 });
  const grey = Uint8ClampedArray.from({ length: width * height }, (_, i) => data[i * 4 + 1]!);
  const bitmap = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(grey, width, height)));
  const found = new QRCodeReader().decode(bitmap, new Map([[DecodeHintType.TRY_HARDER, true]]));
  expect(found.getText()).toBe('L0-A1-002-05-B');
});

test('shows blue and yellow racks, unless the building is empty', async ({ page }, info) => {
  await page.setViewportSize(SMALL);
  const colour = async (address: string, part: Parameters<typeof averageColour>[2]) => {
    await openPage(page, address);
    return averageColour(page, await takePicture(page, info, address), part);
  };
  // The end panel of the nearest rack fills the left edge of this view, next to its front post.
  const panel = { x: 0.02, y: 0.4, width: 0.08, height: 0.2 };
  const [red, green, blue] = await colour('/?camera=aisle&quality=low', panel);
  expect(red).toBeGreaterThan(blue + 0.3);
  expect(green).toBeGreaterThan(blue + 0.2);

  const [emptyRed, , emptyBlue] = await colour('/?camera=aisle&quality=low&empty', panel);
  expect(Math.abs(emptyRed - emptyBlue)).toBeLessThan(0.1);
});

test('opens a single rack bay, seen from its front', async ({ page }, info) => {
  await openPage(page, '/?scene=A1-002');
  await expect(page.locator('#place')).toHaveText('Rack bay');
  const picture = await takePicture(page, info, 'bay');
  // The yellow back panel is only visible from the front, here between the boxes on the fifth shelf.
  const [red, , blue] = await averageColour(page, picture, { x: 0.46, y: 0.13, width: 0.08, height: 0.06 });
  expect(red).toBeGreaterThan(blue + 0.3);
});
