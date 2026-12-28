import { itemsIn, orderBy, weightOf } from '../orders/orders.ts';
import { seededRandom } from '../random.ts';
import { drawShop, SHOP, SHOP_LETTERS } from './brand.ts';
import { drawBarcode, fill, write, type Area, type Pen } from './pen.ts';
import type { Panel } from './print-layout.ts';

/** An empty bag, standing open. */
const BAG = { width: 0.305, depth: 0.178, height: 0.432 } as const;
const SCALE = 0.4 / BAG.width;

/** Where the sides of a paper bag are on its print, all to the same scale, and the sticker with its order. */
export const BAG_PRINT = {
  face: { x: 0, y: 0, width: BAG.width * SCALE, height: BAG.height * SCALE },
  side: { x: 0.42, y: 0, width: BAG.depth * SCALE, height: BAG.height * SCALE },
  plain: { x: 0.68, y: 0.02, width: 0.3, height: 0.5 },
  label: { x: 0, y: 0.578, width: 0.56, height: 0.42 },
} as const satisfies Record<string, Panel>;

/** The sticker of a label printer that prints 4 inches wide. */
export const ORDER_LABEL = { width: 0.1, height: 0.075 } as const;

const KRAFT = '#b98f5e';
const INK = '#1c1d20';

export const BAG_LETTERS = `${SHOP_LETTERS}ORDERPIGEONHOLEItemsitemsBag 1 of kg.,0123456789`;

/** What the barcode on a bag says. */
export function orderCode(order: string): string {
  return `JM-${order}`;
}

/** Brown paper with the name of the shop, and the sticker of an order if there is one. */
export function drawBag(pen: Pen, order: string | undefined, size: number): void {
  const at = ({ x, y, width, height }: Panel): Area => ({ x: x * size, y: y * size, width: width * size, height: height * size });
  fill(pen, KRAFT, { x: 0, y: 0, width: size, height: size });
  const random = seededRandom('kraft paper');
  for (let i = 0; i < 1400; i++) {
    const [x, y, long] = [random() * size, random() * size, (0.004 + 0.02 * random()) * size];
    fill(pen, random() < 0.5 ? 'rgb(70 42 14 / 9%)' : 'rgb(255 228 184 / 12%)', { x, y, width: long, height: Math.max(1, size / 512) });
  }
  const [face, side] = [at(BAG_PRINT.face), at(BAG_PRINT.side)];
  // The folds that let a bag lie flat: one in the middle of each side, and one all around near the bottom.
  fill(pen, 'rgb(70 42 14 / 22%)', { x: side.x + side.width / 2, y: side.y, width: Math.max(1, size / 340), height: side.height });
  for (const area of [face, side]) fill(pen, 'rgb(70 42 14 / 16%)', { ...area, y: area.y + area.height * 0.8, height: Math.max(1, size / 400) });
  // Printed low enough to stay below the fold of a full bag, and above the sticker.
  drawShop(pen, { x: face.x + face.width * 0.16, y: face.y + face.height * 0.46, width: face.width * 0.68, height: face.height * 0.3 }, SHOP.navy, '#8c4a12');
  if (order) drawOrderLabel(pen, order, at(BAG_PRINT.label));
}

function drawOrderLabel(pen: Pen, number: string, area: Area): void {
  const { x, y, width, height } = area;
  const order = orderBy(number);
  const text = { colour: INK, weight: 800 } as const;
  fill(pen, '#fbfaf6', area);
  write(pen, SHOP.name, { x: x + width * 0.04, y: y + height * 0.03, width: width * 0.4, height: height * 0.1 }, text);
  write(pen, `ORDER ${number}`, { x: x + width * 0.03, y: y + height * 0.16, width: width * 0.54, height: height * 0.2 }, text);
  const items = itemsIn(order);
  write(pen, `${items} ${items === 1 ? 'item' : 'items'}, ${weightOf(order).toFixed(2)} kg`, { x: x + width * 0.03, y: y + height * 0.38, width: width * 0.54, height: height * 0.12 }, { ...text, weight: 700 });
  write(pen, 'Bag 1 of 1', { x: x + width * 0.03, y: y + height * 0.51, width: width * 0.4, height: height * 0.1 }, { ...text, weight: 700 });
  // The number that packers and riders look for is the largest thing on it.
  const box = { x: x + width * 0.61, y: y + height * 0.05, width: width * 0.35, height: height * 0.56 };
  fill(pen, INK, box);
  write(pen, 'PIGEONHOLE', { x: box.x + box.width * 0.06, y: box.y + box.height * 0.04, width: box.width * 0.88, height: box.height * 0.18 }, { colour: '#ffffff', weight: 700 });
  write(pen, String(order.pigeonhole), { x: box.x + box.width * 0.06, y: box.y + box.height * 0.2, width: box.width * 0.88, height: box.height * 0.78 }, { colour: '#ffffff', weight: 800 });
  drawBarcode(pen, orderCode(number), { x: x + width * 0.03, y: y + height * 0.65, width: width * 0.94, height: height * 0.33 }, 'CODE128');
}
