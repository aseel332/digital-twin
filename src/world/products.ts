import {
  type BufferGeometry,
  DataArrayTexture,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  MeshStandardNodeMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three/webgpu';
import { attribute, float, mix, normalMap, texture, uv, vertexColor } from 'three/tsl';
import { drawPrint, loadFonts } from '../products/artwork.ts';
import { pilesOf } from '../products/catalogue.ts';
import { printLayout } from '../products/print-layout.ts';
import type { Unit } from '../products/stock.ts';
import type { Product } from '../products/types.ts';
import { finishPacket, loadPackets } from './packet-models.ts';
import { createProductModel } from './product-model.ts';
import { crumplePattern } from './patterns.ts';
import type { Quality } from './quality.ts';

/** How often the crumples repeat across a print, and how steep they are. */
const CRUMPLES = { repeat: 2.5, depth: 0.22 } as const;

/** Draws every unit on the shelves, with one mesh for all units of the same shape. */
export async function createProducts(units: Unit[], quality: Quality): Promise<Group> {
  const group = new Group();
  group.name = 'products';
  if (units.length === 0) return group;

  const products = [...new Set(units.map((unit) => unit.product))];
  const sheetOf = new Map(products.map((product, sheet) => [product, sheet]));
  const [soft, hard] = [units.filter((unit) => unit.packet), units.filter((unit) => !unit.packet)];
  const [prints, packets] = await Promise.all([
    printProducts(products, quality),
    soft.length > 0 ? loadPackets() : new Map<string, BufferGeometry>(),
  ]);

  const [solid, film] = [createMaterial(prints), createFilmMaterial(prints, quality)];
  for (const [product, own] of Map.groupBy(hard, (unit) => unit.product)) {
    group.add(createUnits(product.id, createProductModel(product, quality.roundSides), solid, own, sheetOf));
  }
  for (const [name, own] of Map.groupBy(soft, (unit) => unit.packet!.model.model)) {
    const { product } = own[0]!;
    const [packet, layout] = [packets.get(name), printLayout(product)];
    if (!packet || layout.kind !== 'packet') throw new Error(`"${name}" is missing from packets.glb`);
    group.add(createUnits(name, finishPacket(packet, pilesOf(product).grid, layout, quality.packetStep), film, own, sheetOf));
  }
  return group;
}

function createUnits(
  name: string,
  geometry: BufferGeometry,
  material: MeshStandardNodeMaterial,
  units: Unit[],
  sheetOf: Map<Product, number>,
): InstancedMesh {
  const sheets = units.map((unit) => sheetOf.get(unit.product)!);
  geometry.setAttribute('sheet', new InstancedBufferAttribute(Float32Array.from(sheets), 1));
  const mesh = new InstancedMesh(geometry, material, units.length);
  mesh.name = name;
  // Traces a click on the mesh back to a unit.
  mesh.userData.units = units;
  units.forEach((unit, index) => mesh.setMatrixAt(index, unitMatrix(unit)));
  return mesh;
}

/** Puts a model where a unit is. */
export function unitMatrix({ x, y, up, turn, packet }: Unit): Matrix4 {
  const matrix = new Matrix4().makeRotationY(turn);
  if (packet) matrix.scale(new Vector3(packet.scale.width, packet.scale.height, packet.scale.depth));
  return matrix.setPosition(x, up, y);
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

/** Hard packs: print where there is a label, and plain colour elsewhere. */
function createMaterial(prints: DataArrayTexture): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial();
  const finish = attribute('finish', 'vec2');
  material.colorNode = mix(vertexColor().rgb, printed(prints), finish.x);
  material.roughnessNode = finish.y;
  return material;
}

/** Soft packets, which are printed and crumpled all over. */
function createFilmMaterial(prints: DataArrayTexture, { surfaceDetail, textureSharpness }: Quality): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ roughness: 0.35 });
  material.colorNode = printed(prints);
  if (surfaceDetail) {
    const crumples = crumplePattern();
    crumples.anisotropy = textureSharpness;
    material.normalNode = normalMap(texture(crumples, uv().mul(CRUMPLES.repeat)), float(CRUMPLES.depth));
  }
  return material;
}

function printed(prints: DataArrayTexture) {
  // Decimals are cut off, so half a sheet is added to keep 6.9999 from becoming 6.
  return texture(prints, uv()).depth(attribute('sheet', 'float').add(0.5)).rgb;
}
