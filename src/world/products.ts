import {
  DataArrayTexture,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  MeshStandardNodeMaterial,
  SRGBColorSpace,
} from 'three/webgpu';
import { attribute, mix, texture, uv, vertexColor } from 'three/tsl';
import { drawPrint, loadFonts } from '../products/artwork.ts';
import type { Unit } from '../products/stock.ts';
import type { Product } from '../products/types.ts';
import { createProductModel } from './product-model.ts';
import type { Quality } from './quality.ts';

/** Draws every unit on the shelves, with one mesh per product. */
export async function createProducts(units: Unit[], quality: Quality): Promise<Group> {
  const group = new Group();
  group.name = 'products';
  const byProduct = Map.groupBy(units, (unit) => unit.product);
  if (byProduct.size === 0) return group;

  const products = [...byProduct.keys()];
  const material = createMaterial(await printProducts(products, quality));
  products.forEach((product, sheet) => {
    const own = byProduct.get(product)!;
    const geometry = createProductModel(product, quality.roundSides);
    const sheets = new Array<number>(geometry.attributes.position!.count).fill(sheet);
    geometry.setAttribute('sheet', new Float32BufferAttribute(sheets, 1));

    const mesh = new InstancedMesh(geometry, material, own.length);
    mesh.name = product.id;
    // Traces a click on the mesh back to a unit.
    mesh.userData.units = own;
    own.forEach((unit, index) => mesh.setMatrixAt(index, unitMatrix(unit)));
    group.add(mesh);
  });
  return group;
}

export function unitMatrix({ x, y, up, turn }: Unit): Matrix4 {
  return new Matrix4().makeRotationY(turn).setPosition(x, up, y);
}

/** Prints each product on its own sheet of one texture, so one material fits all. */
async function printProducts(products: Product[], { printSize: size, textureSharpness }: Quality): Promise<DataArrayTexture> {
  await loadFonts(products);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('The browser can not draw product labels');

  const pixels = new Uint8Array(size * size * 4 * products.length);
  products.forEach((product, sheet) => {
    drawPrint(pen, product, size);
    pixels.set(pen.getImageData(0, 0, size, size).data, sheet * size * size * 4);
  });

  const prints = new DataArrayTexture(pixels, size, size, products.length);
  prints.colorSpace = SRGBColorSpace;
  prints.magFilter = LinearFilter;
  prints.minFilter = LinearMipmapLinearFilter;
  prints.generateMipmaps = true;
  prints.anisotropy = textureSharpness;
  prints.needsUpdate = true;
  return prints;
}

function createMaterial(prints: DataArrayTexture): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial();
  const finish = attribute('finish', 'vec2');
  // Decimals are cut off, so half a sheet is added to keep 6.9999 from becoming 6.
  const print = texture(prints, uv()).depth(attribute('sheet', 'float').add(0.5));
  material.colorNode = mix(vertexColor().rgb, print.rgb, finish.x);
  material.roughnessNode = finish.y;
  return material;
}
