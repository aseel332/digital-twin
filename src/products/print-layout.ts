import { packOf, printedProduct } from './catalogue.ts';
import type { Product } from './types.ts';

/** A rectangle on a product's square print, from 0 to 1, with the top left at 0, 0. */
export interface Panel {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where each side of a pack is on its print. Everything is to scale, so nothing is stretched. */
export type PrintLayout =
  | { kind: 'box'; front: Panel; side: Panel; top: Panel }
  /** `wrap` goes once around, with its middle at the front. */
  | { kind: 'round'; wrap: Panel; lid: Panel }
  /** The back is half as big, to leave more pixels for the front. */
  | { kind: 'packet'; front: Panel; back: Panel };

/** The part of a round pack's height that its label covers. */
export const LABEL_BAND = {
  bottle: { from: 0.24, to: 0.6 },
  can: { from: 0.05, to: 0.95 },
  spray: { from: 0.03, to: 0.72 },
  jar: { from: 0.12, to: 0.72 },
  tub: { from: 0.03, to: 0.84 },
  'water-jar': { from: 0.4, to: 0.62 },
} as const;

export function printLayout(product: Product): PrintLayout {
  const { width, depth, height } = product.size;
  const { shape, film } = packOf(product);
  const scaled = (scale: number, x: number, y: number, wide: number, high: number): Panel => ({
    x: x * scale,
    y: y * scale,
    width: wide * scale,
    height: high * scale,
  });

  if (shape === 'produce') throw new Error(`"${product.id}" has no print`);
  if (shape === 'case') return printLayout(printedProduct(product));
  if (shape === 'box') {
    const scale = 1 / Math.max(width + depth, height + depth);
    return {
      kind: 'box',
      front: scaled(scale, 0, 0, width, height),
      side: scaled(scale, width, 0, depth, height),
      top: scaled(scale, 0, height, width, depth),
    };
  }
  if (shape === 'packet') {
    if (!film) throw new Error(`Pack "${product.pack}" has no film`);
    const scale = 1 / Math.max(film.width * 1.5, film.length);
    return {
      kind: 'packet',
      front: scaled(scale, 0, 0, film.width, film.length),
      back: scaled(scale, film.width, 0, film.width / 2, film.length / 2),
    };
  }
  const { from, to } = LABEL_BAND[shape];
  const [around, tall] = [Math.PI * width, (to - from) * height];
  const scale = 1 / Math.max(around, tall + width);
  return {
    kind: 'round',
    wrap: scaled(scale, 0, 0, around, tall),
    lid: scaled(scale, 0, tall, width, width),
  };
}
