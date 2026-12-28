import { DoubleSide, MeshStandardNodeMaterial } from 'three/webgpu';
import type { Equipment } from '../layout/equipment.ts';
import type { ObjectType } from '../layout/types.ts';
import { binPrint, drawBin, drawCarton, drawKraft, drawNameStrip, drawScale, drawSign, drawWood } from '../products/carton-art.ts';
import { productAt, productById, titleOf } from '../products/catalogue.ts';
import { BAG_LETTERS, drawBag } from '../products/bag-art.ts';
import { drawColours } from '../products/colour-chart.ts';
import { BIN_LIP } from '../products/handling.ts';
import { pictureOn } from '../products/notice-art.ts';
import { loadFonts, type Pen } from '../products/pen.ts';
import type { Item } from '../products/stock.ts';
import { seededRandom } from '../random.ts';
import { Copies, placed, plainMaterial } from './copies.ts';
import { createEquipmentModel } from './equipment-models.ts';
import { BAG_MODELS, PACKING_MODELS } from './packing-models.ts';
import { ROOM_MODELS } from './room-models.ts';
import { printed, printSheets } from './prints.ts';
import type { Quality } from './quality.ts';
import { VEHICLE_MODELS } from './vehicle-models.ts';

const ROUGHNESS = { plastic: 0.42, paper: 0.88 } as const;

/** Things that are dull all over, because they are made of paper, cardboard, wood or cloth. */
const DULL = new Set(['broom-bundle', 'mop-bundle', 'flat-cartons', 'clipboard', 'wall-sign', 'notice-board', 'uniform-rail', 'office-desk', 'packing-table', 'delivery-bag']);
/** Printed things that are not. */
const PLASTICS = new Set(['blue-bin', 'weighing-scale']);
/** Things made of many small parts, each in a plain colour from the chart. Some also have a picture. */
const COLOURFUL = new Set([
  ...['broom-bundle', 'mop-bundle', 'bucket-stack'],
  ...Object.keys({ ...ROOM_MODELS, ...PACKING_MODELS, ...VEHICLE_MODELS }).filter((type) => type !== 'crushed-carton'),
]);
/** Everything that is made of brown paper. Only bags with an order in them have its label. */
const PAPER_BAGS = new Set(Object.keys(BAG_MODELS));
/** The share of bins that have a name written on them. */
const WRITTEN = 0.45;

/** What is printed on a thing, if anything. Things with the same `key` share one print. */
interface Print {
  key: string;
  text: string;
  draw: (pen: Pen, size: number) => void;
}

/** Colourful things and paper bags share their materials, because each one takes time to prepare. Everything else has its own. */
function materialOf(type: string): string {
  if (PAPER_BAGS.has(type)) return 'paper bags';
  if (!COLOURFUL.has(type)) return type;
  return DULL.has(type) ? 'dull colours' : 'shiny colours';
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

  return [...Map.groupBy(equipment, ({ type }) => materialOf(type))].flatMap(([name, alike]) => {
    const own = new Map(alike.flatMap((item) => prints.get(item) ?? []).map((print) => [print.key, print]));
    const sheets = [...own.keys()];
    const material = own.size === 0 ? plainMaterial(types[name]!.colour, ROUGHNESS.plastic) : paper(name, [...own.values()]);
    return [...Map.groupBy(alike, ({ type }) => type)].map(([type, items]) =>
      new Copies(type, {
        ...{ levels: [createEquipmentModel(type, types[type]!, smallParts)], material, items, spotOf },
        ...(own.size > 0 && { look: (item: Item) => ({ sheet: sheets.indexOf(prints.get(item as Equipment)!.key) }) }),
      }),
    );
  });

  function paper(name: string, own: Print[]): MeshStandardNodeMaterial {
    const roughness = PLASTICS.has(name) || name === 'shiny colours' ? ROUGHNESS.plastic : ROUGHNESS.paper;
    const material = new MeshStandardNodeMaterial({ roughness, side: DoubleSide });
    material.positionNode = placed();
    // Signs are small and have only a few large words.
    const size = name === 'paper-sign' ? printSize / 2 : printSize;
    material.colorNode = printed(printSheets(own.map(({ draw }) => draw), size, textureSharpness));
    return material;
  }
}

/** Either all things of one type have a print, or none. */
export function printOf({ type, size, holds, place, sign, order }: Equipment): Print | undefined {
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
  if (type === 'pallet' || type === 'pallet-wide') return { key: 'wood', text: '', draw: drawWood };
  if (PAPER_BAGS.has(type)) return { key: `bag ${order}`, text: BAG_LETTERS, draw: (pen, pixels) => drawBag(pen, order, pixels) };
  if (COLOURFUL.has(type)) return pictureOn(type, { sign, order }) ?? { key: 'colours', text: '', draw: drawColours };
  return undefined;
}
