import { type BufferGeometry, DataTexture, FloatType, MeshStandardNodeMaterial, RGBAFormat } from 'three/webgpu';
import { attribute, float, int, ivec2, mix, normalMap, normalView, positionViewDirection, step, texture, textureLoad, uv, varying, vertexIndex } from 'three/tsl';
import { drawPrint } from '../products/artwork.ts';
import { caseGrid, packOf, pilesOf } from '../products/catalogue.ts';
import { loadFonts } from '../products/pen.ts';
import { printLayout } from '../products/print-layout.ts';
import type { Item, Unit } from '../products/stock.ts';
import type { Product } from '../products/types.ts';
import { Copies, modelOf, placed, sheetOf } from './copies.ts';
import { loadModels } from './model-file.ts';
import { createPacketModels, packetPoints } from './packet-models.ts';
import { crumplePattern } from './patterns.ts';
import { printed, printSheets } from './prints.ts';
import { createProduce } from './produce.ts';
import { createCaseModel, createPackModel, FIRST_PLAIN, PARTS, partsOf, ROUGHNESS, type HardShape } from './product-model.ts';
import type { Quality } from './quality.ts';

/** How often the crumples repeat across a print, and how steep they are. */
const CRUMPLES = { repeat: 2.5, depth: 0.22 } as const;
/** The clear film around cases of bottles, and of bags. `steepest` is the smallest slant that still makes it whiter. */
const FILM = { opacity: 0.13, steepest: 0.12, roughness: 0.12, crumples: { repeat: 1.5, depth: 0.5 } } as const;

/** Draws every unit in the store, with one model for all units of the same shape. */
export async function createProducts(units: Unit[], spotOf: (item: Item) => number, quality: Quality): Promise<Copies[]> {
  if (units.length === 0) return [];
  const byShape = Map.groupBy(units, ({ product }) => packOf(product).shape);
  const none = new Map<string, BufferGeometry>();
  const [packets, produce] = await Promise.all([
    byShape.has('packet') ? loadModels('packets') : none,
    byShape.has('produce') ? loadModels('produce') : none,
    loadFonts([...new Set(units.map(({ product }) => product))].map(({ name, localName }) => `${name}${localName}₹`).join('')),
  ]);
  const film = filmMaterial(quality);
  const copies = await Promise.all([...byShape].map(([shape, own]) => {
    if (shape === 'packet') return createPackets(own, packets, spotOf, quality);
    if (shape === 'produce') return createProduce(own, produce, film, spotOf, quality);
    if (shape === 'case') return createCases(own, film, spotOf, quality);
    return [createPacks(shape, packLevels(shape, quality), own, spotOf, quality)];
  }));
  return copies.flat();
}

function packLevels(shape: HardShape, { roundSides }: Quality): BufferGeometry[] {
  return (shape === 'box' ? [0] : roundSides).map((sides) => createPackModel(shape, sides));
}

function filmMaterial({ surfaceDetail }: Quality): MeshStandardNodeMaterial {
  const film = new MeshStandardNodeMaterial({
    ...{ color: '#ffffff', roughness: FILM.roughness },
    ...{ transparent: true, depthWrite: false },
  });
  film.positionNode = placed();
  // Seen from the side, there is more film to look through. This gives bags their whitish outline.
  const across = normalView.dot(positionViewDirection).abs().max(FILM.steepest);
  film.opacityNode = float(1 - FILM.opacity).pow(across.reciprocal()).oneMinus();
  if (surfaceDetail) {
    const { repeat, depth } = FILM.crumples;
    film.normalNode = normalMap(texture(crumplePattern(), uv().mul(repeat)), float(depth));
  }
  return film;
}

/** Blocks of bottles, with clear film around them. */
function createCases(units: Unit[], film: MeshStandardNodeMaterial, spotOf: (item: Item) => number, quality: Quality): Copies[] {
  const grids = Map.groupBy(units, ({ product }) => Object.values(caseGrid(product)).join(' x '));
  return [
    ...[...grids].map(([grid, own]) => {
      // There are many bottles in a case, so each one is simpler than a bottle by itself.
      const levels = quality.roundSides.slice(1).map((sides) => createCaseModel(caseGrid(own[0]!.product), sides));
      return createPacks(`case of ${grid}`, levels, own, spotOf, quality);
    }),
    new Copies('film', { levels: packLevels('box', quality), material: film, items: units, spotOf }),
  ];
}

/** Everything that shares a hard model, such as every bottle. */
function createPacks(name: string, levels: BufferGeometry[], units: Unit[], spotOf: (item: Item) => number, quality: Quality): Copies {
  const { products, sheets, prints } = printsFor(units, quality);
  // A table with a row for each product and a column for each part.
  const table = new DataTexture(Float32Array.from(products.flatMap(partsOf)), PARTS.length, products.length, RGBAFormat, FloatType);
  table.needsUpdate = true;

  const material = new MeshStandardNodeMaterial();
  material.positionNode = placed();
  // The same for all corners of a triangle, so these stay the same in between.
  const part = attribute<'float'>('part', 'float');
  const values = varying(textureLoad(table, ivec2(int(part), int(sheetOf))));
  const plain = varying(step(FIRST_PLAIN, part));
  const print = printed(prints, values.xy.add(uv().mul(values.zw)));
  material.colorNode = mix(print, values.rgb, plain);
  material.roughnessNode = mix(float(ROUGHNESS.print), values.a, plain);

  return new Copies(name, {
    levels,
    material,
    items: units,
    spotOf,
    look: (item) => ({ sheet: sheets.get((item as Unit).product)! }),
  });
}

/** Soft packets, which are printed and crumpled all over. Each kind of packet has its own grid of points. */
function createPackets(
  units: Unit[],
  models: Map<string, BufferGeometry>,
  spotOf: (item: Item) => number,
  { packetSteps, surfaceDetail, textureSharpness, ...quality }: Quality,
): Copies[] {
  const { sheets, prints } = printsFor(units, { ...quality, textureSharpness });
  const crumples = surfaceDetail && crumplePattern();
  if (crumples) crumples.anisotropy = textureSharpness;

  return [...Map.groupBy(units, ({ product }) => product.pack)].map(([pack, own]) => {
    const { product } = own[0]!;
    const layout = printLayout(product);
    if (layout.kind !== 'packet') throw new Error(`"${product.id}" is not a packet`);
    const names = [...new Set(own.map((unit) => unit.packet!.model.model))];
    const shapes = names.map((name) => {
      const shape = models.get(name);
      if (!shape) throw new Error(`"${name}" is missing from packets.glb`);
      return shape;
    });
    const levels = createPacketModels(pilesOf(product).grid, layout, packetSteps);
    for (const shape of shapes) shape.setIndex(levels[0]!.index);

    const points = packetPoints(shapes);
    const point = (row: number) => textureLoad(points, ivec2(int(vertexIndex), int(modelOf).mul(2).add(row))).xyz;
    const material = new MeshStandardNodeMaterial({ roughness: packOf(product).woven ? 0.6 : 0.24 });
    material.positionNode = placed(point(0), point(1));
    material.colorNode = printed(prints);
    if (crumples) material.normalNode = normalMap(texture(crumples, uv().mul(CRUMPLES.repeat)), float(CRUMPLES.depth));

    const modelName = (item: Item): number => names.indexOf((item as Unit).packet!.model.model);
    return new Copies(pack, {
      levels,
      material,
      items: own,
      spotOf,
      look: (item) => ({ sheet: sheets.get((item as Unit).product)!, model: modelName(item) }),
      shapeOf: (item) => shapes[modelName(item)]!,
    });
  });
}

/** One sheet for each product, and the number of each product's sheet. */
function printsFor(units: Unit[], { printSize, textureSharpness }: Pick<Quality, 'printSize' | 'textureSharpness'>) {
  const products: Product[] = [...new Set(units.map(({ product }) => product))];
  return {
    products,
    sheets: new Map(products.map((product, sheet) => [product, sheet])),
    prints: printSheets(products.map((product) => (pen, size) => drawPrint(pen, product, size)), printSize, textureSharpness),
  };
}
