import { DoubleSide, MeshStandardNodeMaterial } from 'three/webgpu';
import type { Equipment } from '../layout/equipment.ts';
import type { ObjectType } from '../layout/types.ts';
import { drawCarton, drawKraft, drawSign, drawWood } from '../products/carton-art.ts';
import { productById, titleOf } from '../products/catalogue.ts';
import { loadFonts, type Pen } from '../products/pen.ts';
import type { Item } from '../products/stock.ts';
import { Copies, placed, plainMaterial } from './copies.ts';
import { createEquipmentModel } from './equipment-models.ts';
import { printed, printSheets } from './prints.ts';
import type { Quality } from './quality.ts';

const ROUGHNESS = { plastic: 0.42, paper: 0.88 } as const;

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

    const paper = new MeshStandardNodeMaterial({ roughness: ROUGHNESS.paper, side: DoubleSide });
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
  if (type === 'cardboard-tray' || type.endsWith('carton')) return { key: 'cardboard', text: '', draw: drawKraft };
  if (type.startsWith('pallet')) return { key: 'wood', text: '', draw: drawWood };
  return undefined;
}
