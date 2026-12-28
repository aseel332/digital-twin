import { expect, test as base, type Page, type TestInfo } from '@playwright/test';

export { expect };

/** Fails any test during which the browser reports an error. */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(message.text());
      });
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

/** A small window, for tests that don't need detail. It draws much faster without a graphics card. */
export const SMALL = { width: 640, height: 360 };

/** Opens an address and waits until frames are being drawn. */
export async function openPage(page: Page, address: string, timeout = 30_000): Promise<void> {
  await page.goto(address);
  await expect(page.locator('#fps')).toHaveText(/^\d+$/, { timeout });
}

/** Takes a picture of the store alone, without the buttons and text on top. */
export async function takePicture(page: Page, info: TestInfo, name: string): Promise<Buffer> {
  const style = 'body > :not(#view) { display: none !important; }';
  const picture = await page.locator('#view').screenshot({ style });
  await info.attach(name, { body: picture, contentType: 'image/png' });
  return picture;
}

type Rgb = [red: number, green: number, blue: number];

interface Pixels {
  width: number;
  height: number;
  /** Red, green, blue and opacity of each pixel, from 0 to 255. */
  data: Buffer;
}

/** Unpacks a picture, or part of it with positions from 0 to 1, using the browser. */
export async function readPixels(
  page: Page,
  picture: Buffer,
  part = { x: 0, y: 0, width: 1, height: 1 },
): Promise<Pixels> {
  const { width, height, data } = await page.evaluate(
    async ({ data, part }) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(
        Math.round(part.x * image.width),
        Math.round(part.y * image.height),
        Math.round(part.width * image.width),
        Math.round(part.height * image.height),
      );
      const file = new FileReader();
      file.readAsDataURL(new Blob([pixels.data]));
      await new Promise((resolve) => (file.onload = resolve));
      return { width: pixels.width, height: pixels.height, data: String(file.result).split(',')[1]! };
    },
    { data: picture.toString('base64'), part },
  );
  return { width, height, data: Buffer.from(data, 'base64') };
}

/** Counts the pixels of the green outline that marks what a task is about, in part of the picture. */
export async function greenPixels(page: Page, picture: Buffer, part?: { x: number; y: number; width: number; height: number }): Promise<number> {
  const { data } = await readPixels(page, picture, part);
  let green = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 1]! > 170 && data[i]! < 140 && data[i + 2]! < 170) green++;
  return green;
}

/** The average colour of a picture, or of part of it, with colours from 0 to 1. */
export async function averageColour(
  page: Page,
  picture: Buffer,
  part?: { x: number; y: number; width: number; height: number },
): Promise<Rgb> {
  const { data } = await readPixels(page, picture, part);
  const sum: Rgb = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    for (const channel of [0, 1, 2] as const) sum[channel] += data[i + channel]! / 255;
  }
  const count = data.length / 4;
  return [sum[0] / count, sum[1] / count, sum[2] / count];
}

export function brightness([red, green, blue]: Rgb): number {
  return (red + green + blue) / 3;
}
