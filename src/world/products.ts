import { type BufferGeometry, type DataArrayTexture, Group, MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, float, mix, normalMap, texture, uv, vertexColor } from 'three/tsl';
import { drawPrint } from '../products/artwork.ts';
import { pilesOf } from '../products/catalogue.ts';
import { loadFonts } from '../products/pen.ts';
import { printLayout } from '../products/print-layout.ts';
import type { Unit } from '../products/stock.ts';
import { createInstances, printed, printSheets } from './instances.ts';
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
  const sheetsOf = (own: Unit[]): number[] => own.map(({ product }) => sheetOf.get(product)!);
  const [packets] = await Promise.all([
    soft.length > 0 ? loadPackets() : new Map<string, BufferGeometry>(),
    loadFonts(products.map(({ name, localName }) => `${name}${localName}₹`).join('')),
  ]);
  const prints = printSheets(products.map((product) => (pen, size) => drawPrint(pen, product, size)), quality);

  const [solid, film] = [createMaterial(prints), createFilmMaterial(prints, quality)];
  for (const [product, own] of Map.groupBy(hard, (unit) => unit.product)) {
    group.add(createInstances(product.id, createProductModel(product, quality.roundSides), solid, own, sheetsOf(own)));
  }
  for (const [name, own] of Map.groupBy(soft, (unit) => unit.packet!.model.model)) {
    const { product } = own[0]!;
    const [packet, layout] = [packets.get(name), printLayout(product)];
    if (!packet || layout.kind !== 'packet') throw new Error(`"${name}" is missing from packets.glb`);
    const model = finishPacket(packet, pilesOf(product).grid, layout, quality.packetStep);
    group.add(createInstances(name, model, film, own, sheetsOf(own)));
  }
  return group;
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
  const material = new MeshStandardNodeMaterial({ roughness: 0.24 });
  material.colorNode = printed(prints);
  if (surfaceDetail) {
    const crumples = crumplePattern();
    crumples.anisotropy = textureSharpness;
    material.normalNode = normalMap(texture(crumples, uv().mul(CRUMPLES.repeat)), float(CRUMPLES.depth));
  }
  return material;
}
