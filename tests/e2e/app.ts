import { expect, test as base, type Page } from '@playwright/test';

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

/** Opens an address and waits until frames are being drawn. */
export async function openPage(page: Page, address: string, timeout = 15_000): Promise<void> {
  await page.goto(address);
  await expect(page.locator('#fps')).toHaveText(/^\d+$/, { timeout });
}

type Rgb = [red: number, green: number, blue: number];

/** The average colour of a picture, or of part of it, with positions and colours from 0 to 1. */
export async function averageColour(
  page: Page,
  picture: Buffer,
  part = { x: 0, y: 0, width: 1, height: 1 },
): Promise<Rgb> {
  return page.evaluate(
    async ({ data, part }) => {
      const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const { data: pixels } = context.getImageData(
        Math.round(part.x * image.width),
        Math.round(part.y * image.height),
        Math.round(part.width * image.width),
        Math.round(part.height * image.height),
      );
      const sum: [number, number, number] = [0, 0, 0];
      for (let i = 0; i < pixels.length; i += 4) {
        for (const channel of [0, 1, 2] as const) sum[channel] += pixels[i + channel]! / 255;
      }
      const count = pixels.length / 4;
      return [sum[0] / count, sum[1] / count, sum[2] / count] as [number, number, number];
    },
    { data: picture.toString('base64'), part },
  );
}

export function brightness([red, green, blue]: Rgb): number {
  return (red + green + blue) / 3;
}
