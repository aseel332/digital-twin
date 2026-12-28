import { DoubleSide, MeshStandardNodeMaterial } from 'three/webgpu';
import type { Equipment } from '../layout/equipment.ts';
import type { ObjectType } from '../layout/types.ts';
import { binPrint, drawBin, drawCarton, drawColours, drawKraft, drawNameStrip, drawScale, drawSign, drawWood } from '../products/carton-art.ts';
import { productAt, productById, titleOf } from '../products/catalogue.ts';
import { BIN_LIP } from '../products/handling.ts';
import { loadFonts, type Pen } from '../products/pen.ts';
import type { Item } from '../products/stock.ts';
import { seededRandom } from '../random.ts';
import { Copies, placed, plainMaterial } from './copies.ts';
import { createEquipmentModel } from './equipment-models.ts';
import { printed, printSheets } from './prints.ts';
import type { Quality } from './quality.ts';

const ROUGHNESS = { plastic: 0.42, paper: 0.88 } as const;

/** Printed things that are not made of paper, cardboard or wood. */
const PLASTICS = new Set(['blue-bin', 'weighing-scale', 'bucket-stack']);
/** Things made of many small parts, each in one of a few plain colours. */
const COLOURFUL = new Set(['broom-bundle', 'mop-bundle', 'bucket-stack']);
/** The share of bins that have a name written on them. */
const WRITTEN = 0.45;

/** What is printed on a thing, if anything. Things with the same `key` share one print. */
interface Print {
  key: string;
  text: string;
  draw: (pen: Pen, size: number) => void;
}

/** Draws the crates, cartons, trays, stools, signs and pallets, with one model for each type. */
export async function createEquipment(
  equipment: Equipment[],
  types: Record<string, ObjectType>,
  spotOf: (item: Item) => number,
  { printSize, textureSharpness, smallParts }: Quality,
): Promise<Copies[]> {
  const prints = new Map(equipment.flatMap((item): [Item, Print][] => {
    const print = printOf(item);
    return print ? [[item, print]] : [];
  }));
  await loadFonts([...prints.values()].map(({ text }) => text).join(''));

  return [...Map.groupBy(equipment, ({ type }) => type)].map(([name, items]) => {
    const type = types[name]!;
    const own = new Map(items.flatMap((item) => prints.get(item) ?? []).map((print) => [print.key, print]));
    const model = { levels: [createEquipmentModel(name, type, smallParts)], items, spotOf };
    if (own.size === 0) return new Copies(name, { ...model, material: plainMaterial(type.colour, ROUGHNESS.plastic) });

    const roughness = PLASTICS.has(name) ? ROUGHNESS.plastic : ROUGHNESS.paper;
    const paper = new MeshStandardNodeMaterial({ roughness, side: DoubleSide });
    paper.positionNode = placed();
    // Signs are small and have only a few large words.
    const size = name === 'paper-sign' ? printSize / 2 : printSize;
    paper.colorNode = printed(printSheets([...own.values()].map(({ draw }) => draw), size, textureSharpness));
    const sheets = [...own.keys()];
    return new Copies(name, { ...model, material: paper, look: (item) => ({ sheet: sheets.indexOf(prints.get(item)!.key) }) });
  });
}

/** Either all things of one type have a print, or none. */
export function printOf({ type, size, holds, place }: Equipment): Print | undefined {
  if (type.endsWith('carton') && holds) {
    const product = productById(holds.product);
    return {
      key: `${type} ${holds.product} ${holds.count}`,
      text: `${product.brand}${product.name}${product.net}QTY ×0123456789`.toUpperCase() + product.name,
      draw: (pen, pixels) => drawCarton(pen, product, holds.count, size, pixels),
    };
  }
  if (type === 'paper-sign') {
    const title = titleOf(place!);
    return { key: `sign ${place}`, text: `${title}${place}`, draw: (pen, pixels) => drawSign(pen, title, place!, size, pixels) };
  }
  if (type === 'name-strip') {
    const name = productAt(place!)?.name ?? 'Empty';
    return { key: name, text: name, draw: (pen, pixels) => drawNameStrip(pen, name, size, pixels) };
  }
  if (type === 'blue-bin') {
    const name = seededRandom(`${place} written`)() < WRITTEN ? productAt(place!)?.name : undefined;
    return { key: `bin ${name}`, text: name ?? '', draw: (pen, pixels) => drawBin(pen, name, binPrint(size, BIN_LIP), pixels) };
  }
  if (type === 'weighing-scale') return { key: 'scale', text: 'WEIGHTPRICETOTALTOLVIKkg/ ₹0.', draw: drawScale };
  if (type === 'cardboard-tray' || type.endsWith('carton')) return { key: 'cardboard', text: '', draw: drawKraft };
  if (type.startsWith('pallet')) return { key: 'wood', text: '', draw: drawWood };
  if (COLOURFUL.has(type)) return { key: 'colours', text: '', draw: drawColours };
  return undefined;
}
