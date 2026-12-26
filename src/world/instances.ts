import {
  type BufferGeometry,
  DataArrayTexture,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  Matrix4,
  SRGBColorSpace,
  Vector3,
} from 'three/webgpu';
import { attribute, texture, uv } from 'three/tsl';
import type { Pen } from '../products/pen.ts';
import { isUnit, type Item } from '../products/stock.ts';
import type { Quality } from './quality.ts';

/** Draws many items of the same shape as one mesh. `sheets` is the print that each one gets. */
export function createInstances(
  name: string,
  geometry: BufferGeometry,
  material: Material,
  items: Item[],
  sheets?: number[],
): InstancedMesh {
  if (sheets) geometry.setAttribute('sheet', new InstancedBufferAttribute(Float32Array.from(sheets), 1));
  const mesh = new InstancedMesh(geometry, material, items.length);
  mesh.name = name;
  // Traces a click on the mesh back to an item.
  mesh.userData.items = items;
  items.forEach((item, index) => mesh.setMatrixAt(index, itemMatrix(item)));
  return mesh;
}

/** Puts a model where an item is. */
export function itemMatrix(item: Item): Matrix4 {
  const { x, y, up, turn } = item;
  const matrix = new Matrix4().makeRotationY(turn);
  if (isUnit(item) && item.packet) {
    const { width, height, depth } = item.packet.scale;
    matrix.scale(new Vector3(width, height, depth));
  }
  return matrix.setPosition(x, up, y);
}

/** Draws each print on its own sheet of one texture, so one material fits all. */
export function printSheets(draw: ((pen: Pen, size: number) => void)[], quality: Quality): DataArrayTexture {
  const size = quality.printSize;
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
  prints.anisotropy = quality.textureSharpness;
  prints.needsUpdate = true;
  return prints;
}

/** The colour of an item's own print. */
export function printed(prints: DataArrayTexture) {
  // Decimals are cut off, so half a sheet is added to keep 6.9999 from becoming 6.
  return texture(prints, uv()).depth(attribute('sheet', 'float').add(0.5)).rgb;
}
