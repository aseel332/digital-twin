import type { Sign } from '../layout/types.ts';
import { goodsOf, itemsIn, ORDERS, orderBy } from '../orders/orders.ts';
import { drawShop, drawTwins, SHOP } from './brand.ts';
import { productById } from './catalogue.ts';
import { fill, inside, shrink, write, type Area, type Pen } from './pen.ts';
import type { Panel } from './print-layout.ts';

// Everything that is written or shown where orders are packed, picked up and driven away.

const PAPER = '#f6f5ef';
const INK = '#1c1d20';
const SCREEN = '#101a2b';
const GOOD = '#3fcf7f';

/** Number plates at the back are 200 × 100 mm. At the front they are long and low. */
const ON_VEHICLE = {
  rear: { x: 0, y: 0, width: 0.6, height: 0.3 },
  front: { x: 0, y: 0.32, width: 0.94, height: 0.15 },
  body: { x: 0.65, y: 0.02, width: 0.3, height: 0.25 },
} as const satisfies Record<string, Panel>;

/** Where the pictures of each thing are on its sheet. Each part has the shape of the thing that it is on. */
export const PICKUP_PICTURES = {
  'order-screen': { screen: { x: 0, y: 0, width: 1, height: 0.625 } },
  'pickup-screen': { screen: { x: 0, y: 0, width: 1, height: 0.5625 } },
  'pickup-counter': { front: { x: 0, y: 0, width: 1, height: 0.7 } },
  'delivery-bag': { front: { x: 0, y: 0, width: 0.75, height: 0.75 } },
  // The sign is long, so its two halves are drawn below each other to make the letters sharper.
  'shop-sign': { left: { x: 0, y: 0, width: 1, height: 0.7 / 1.9 }, right: { x: 0, y: 0.375, width: 1, height: 0.7 / 1.9 } },
  motorcycle: ON_VEHICLE,
  scooter: ON_VEHICLE,
} as const satisfies Record<string, Record<string, Panel>>;

/** What is written on one thing: words, or the number of an order. */
export interface Shown {
  sign?: Sign | undefined;
  order?: string | undefined;
}

export type Draw = (pen: Pen, at: (panel: Panel) => Area, shown: Shown) => void;

export const DRAWN_AT_PICKUP: Record<keyof typeof PICKUP_PICTURES, Draw> = {
  'order-screen': (pen, at, { order }) => {
    const screen = at(PICKUP_PICTURES['order-screen'].screen);
    if (order) drawOrder(pen, screen, order);
    else drawFreeStation(pen, screen);
  },
  'pickup-screen': (pen, at) => drawReadyOrders(pen, at(PICKUP_PICTURES['pickup-screen'].screen)),
  'pickup-counter': (pen, at) => drawShop(pen, at(PICKUP_PICTURES['pickup-counter'].front), '#ffffff', SHOP.yellow, SHOP.navy),
  'delivery-bag': (pen, at) => drawDeliveryBag(pen, at(PICKUP_PICTURES['delivery-bag'].front)),
  'shop-sign': (pen, at) => {
    const { left, right } = PICKUP_PICTURES['shop-sign'];
    for (const [half, shift] of [[at(left), 0], [at(right), -1]] as const) {
      inside(pen, half, () => drawShopSign(pen, { ...half, x: half.x + shift * half.width, width: half.width * 2 }));
    }
  },
  motorcycle: drawVehicle,
  scooter: drawVehicle,
};

/** What a packer sees: everything that has to be in the bag, and the number of the pigeonhole that it goes to. */
function drawOrder(pen: Pen, area: Area, number: string): void {
  const order = orderBy(number);
  const goods = goodsOf(order);
  inside(pen, area, ({ x, y, width, height }) => {
    fill(pen, PAPER, area);
    fill(pen, SHOP.navy, { x, y, width, height: height * 0.16 });
    write(pen, `ORDER ${number}`, { x: x + width * 0.03, y: y + height * 0.02, width: width * 0.34, height: height * 0.12 }, { colour: '#ffffff', weight: 800 });
    write(pen, `${itemsIn(order)} items`, { x: x + width * 0.42, y: y + height * 0.03, width: width * 0.2, height: height * 0.1 }, { colour: SHOP.yellow, weight: 700 });
    const line = Math.min(0.1, 0.8 / goods.length) * height;
    goods.forEach(({ product, count }, row) => {
      const top = y + height * 0.18 + row * line;
      const { name, net } = productById(product);
      const words = `${name}, ${net}`;
      fill(pen, row % 2 ? '#e8edf3' : '#f8f9fb', { x, y: top, width: width * 0.66, height: line });
      write(pen, `${count} ×`, { x: x + width * 0.01, y: top + line * 0.08, width: width * 0.08, height: line * 0.84 }, { colour: '#a52019', weight: 800 });
      write(pen, words.length > 30 ? `${words.slice(0, 29)}.` : words, { x: x + width * 0.1, y: top + line * 0.08, width: width * 0.54 * Math.min(1, words.length / 24), height: line * 0.84 }, { colour: INK, weight: 700 });
    });
    const box = { x: x + width * 0.69, y: y + height * 0.2, width: width * 0.28, height: height * 0.5 };
    fill(pen, INK, box);
    write(pen, 'PIGEONHOLE', { x: box.x + box.width * 0.08, y: box.y + box.height * 0.04, width: box.width * 0.84, height: box.height * 0.18 }, { colour: '#ffffff', weight: 700 });
    write(pen, String(order.pigeonhole), { x: box.x + box.width * 0.08, y: box.y + box.height * 0.22, width: box.width * 0.84, height: box.height * 0.74 }, { colour: SHOP.yellow, weight: 800 });
    const button = { x: box.x, y: y + height * 0.76, width: box.width, height: height * 0.18 };
    fill(pen, GOOD, button);
    write(pen, 'PRINT LABEL', shrink(button, 0.08, 0.14), { colour: '#0c2a18', weight: 800 });
  });
}

function drawFreeStation(pen: Pen, area: Area): void {
  const { x, y, width, height } = area;
  fill(pen, SHOP.navy, area);
  drawTwins(pen, { x: x + width * 0.4, y: y + height * 0.12, width: width * 0.2, height: height * 0.24 }, '#ffffff', SHOP.yellow);
  write(pen, 'SCAN THE NEXT CRATE', { x: x + width * 0.12, y: y + height * 0.46, width: width * 0.76, height: height * 0.2 }, { colour: '#ffffff', weight: 800 });
  write(pen, 'Station is free', { x: x + width * 0.3, y: y + height * 0.72, width: width * 0.4, height: height * 0.12 }, { colour: SHOP.yellow, weight: 700 });
}

/** The orders that wait for a rider, each with its pigeonhole, and the ones that are still being packed. */
function drawReadyOrders(pen: Pen, area: Area): void {
  const all = Object.entries(ORDERS);
  const ready = all.filter(([, { stage }]) => stage === 'waiting');
  const [columns, rows] = [5, 6];
  inside(pen, area, ({ x, y, width, height }) => {
    fill(pen, SCREEN, area);
    fill(pen, SHOP.navy, { x, y, width, height: height * 0.15 });
    write(pen, 'READY FOR PICKUP', { x: x + width * 0.02, y: y + height * 0.02, width: width * 0.44, height: height * 0.11 }, { colour: '#ffffff', weight: 800 });
    write(pen, 'ORDER : PIGEONHOLE', { x: x + width * 0.66, y: y + height * 0.035, width: width * 0.32, height: height * 0.08 }, { colour: SHOP.yellow, weight: 700 });
    ready.slice(0, columns * rows).forEach(([number, { pigeonhole }], i) => {
      const [column, row] = [Math.floor(i / rows), i % rows];
      const card = { x: x + width * (0.012 + column * 0.196), y: y + height * (0.17 + row * 0.115), width: width * 0.188, height: height * 0.105 };
      fill(pen, '#1b2a44', card);
      write(pen, number, { x: card.x + card.width * 0.04, y: card.y, width: card.width * 0.5, height: card.height }, { colour: '#e9eef6', weight: 700 });
      write(pen, String(pigeonhole), { x: card.x + card.width * 0.6, y: card.y - card.height * 0.05, width: card.width * 0.34, height: card.height * 1.05 }, { colour: GOOD, weight: 800 });
    });
    const packing = all.filter(([, { stage }]) => stage !== 'waiting').map(([number]) => number);
    write(pen, `BEING PACKED: ${packing.join(', ')}`, { x: x + width * 0.02, y: y + height * 0.875, width: width * 0.6, height: height * 0.1 }, { colour: SHOP.yellow, weight: 700 });
  });
}

/** The bag that a rider carries on the back, with a strip that shines in headlights. */
function drawDeliveryBag(pen: Pen, area: Area): void {
  const { x, y, width, height } = area;
  fill(pen, SHOP.navy, area);
  drawShop(pen, { x: x + width * 0.1, y: y + height * 0.14, width: width * 0.8, height: height * 0.52 }, '#ffffff', SHOP.yellow);
  fill(pen, SHOP.yellow, { x, y: y + height * 0.76, width, height: height * 0.12 });
  fill(pen, '#e4e8ea', { x, y: y + height * 0.795, width, height: height * 0.05 });
}

function drawShopSign(pen: Pen, area: Area): void {
  const { x, y, width, height } = area;
  fill(pen, SHOP.navy, area);
  for (const up of [0, 0.95]) fill(pen, SHOP.yellow, { x, y: y + height * up, width, height: height * 0.05 });
  drawTwins(pen, { x: x + width * 0.025, y: y + height * 0.14, width: width * 0.17, height: height * 0.7 }, '#ffffff', SHOP.yellow);
  write(pen, SHOP.name, { x: x + width * 0.215, y: y + height * 0.12, width: width * 0.45, height: height * 0.6 }, { colour: '#ffffff', weight: 800 });
  write(pen, SHOP.promise, { x: x + width * 0.225, y: y + height * 0.73, width: width * 0.43, height: height * 0.18 }, { colour: SHOP.yellow, weight: 700 });
  write(pen, SHOP.local, { x: x + width * 0.69, y: y + height * 0.16, width: width * 0.29, height: height * 0.6 }, { colour: SHOP.yellow, weight: 800 });
}

/** Black letters on white, as on private vehicles. The letters stand in two rows at the back. */
function drawVehicle(pen: Pen, at: (panel: Panel) => Area, { sign }: Shown): void {
  const { rear, front, body } = ON_VEHICLE;
  const paint = at(body);
  fill(pen, sign!.colour, { ...paint, x: paint.x - paint.width * 0.05, width: paint.width * 1.1 });
  const words = { colour: INK, weight: 800 } as const;
  for (const plate of [rear, front]) fill(pen, PAPER, at(plate));
  write(pen, sign!.title, shrink(at(rear), 0.05, 0.05), { ...words, lines: 2 });
  write(pen, sign!.title, shrink(at(front), 0.03, 0.06), words);
}
