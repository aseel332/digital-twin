import {
  DataArrayTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Node,
  SRGBColorSpace,
} from 'three/webgpu';
import { texture, uv } from 'three/tsl';
import type { Pen } from '../products/pen.ts';
import { sheetOf } from './copies.ts';

/** Every graphics card can hold at least this many sheets in one texture. */
const MOST_SHEETS = 256;

/** Draws each print on its own sheet of one texture, so one material fits all. */
export function printSheets(draw: ((pen: Pen, size: number) => void)[], size: number, sharpness: number): DataArrayTexture {
  if (draw.length > MOST_SHEETS) throw new Error(`${draw.length} prints do not fit in one texture`);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('The browser can not draw product labels');

  const pixels = new Uint8Array(size * size * 4 * draw.length);
  draw.forEach((drawSheet, sheet) => {
    drawSheet(pen, size);
    pixels.set(pen.getImageData(0, 0, size, size).data, sheet * size * size * 4);
  });

  const prints = new DataArrayTexture(pixels, size, size, draw.length);
  prints.colorSpace = SRGBColorSpace;
  prints.magFilter = LinearFilter;
  prints.minFilter = LinearMipmapLinearFilter;
  prints.generateMipmaps = true;
  prints.anisotropy = sharpness;
  // The graphics card has its own copy after the first frame, and this one is large.
  prints.onUpdate = () => {
    prints.image.data = null as never;
  };
  prints.needsUpdate = true;
  return prints;
}

/** The colour of a copy's own print, at a place from 0 to 1. */
export function printed(prints: DataArrayTexture, place: Node<'vec2'> = uv()): Node<'vec3'> {
  // Decimals are cut off, so half a sheet is added to keep 6.9999 from becoming 6.
  return texture(prints, place).depth(sheetOf.add(0.5)).rgb;
}
