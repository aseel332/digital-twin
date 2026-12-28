import { fill, inside, write, type Area, type Pen } from './pen.ts';

/** The made-up shop that this store belongs to. "Judwa" is Hindi for twin. */
export const SHOP = { name: 'JUDWA MART', local: 'जुड़वा मार्ट', promise: 'GROCERIES IN MINUTES', navy: '#22304f', yellow: '#f0b91f' } as const;

/** Every letter in the shop's name and promise, to load their shapes in time. */
export const SHOP_LETTERS = `${SHOP.name}${SHOP.local}${SHOP.promise}`;

/** Two shopping bags side by side that look the same, except for their colours. */
export function drawTwins(pen: Pen, { x, y, width, height }: Area, left: string, right: string): void {
  const side = Math.min(width / 1.5, height);
  const [startX, startY] = [x + (width - side * 1.5) / 2, y + (height - side) / 2];
  for (const [shift, colour] of [[0, left], [0.72, right]] as const) {
    const bag = { x: startX + shift * side, y: startY + side * 0.28, width: side * 0.78, height: side * 0.72 };
    pen.strokeStyle = colour;
    pen.lineWidth = side * 0.07;
    pen.beginPath();
    pen.arc(bag.x + bag.width / 2, bag.y, side * 0.2, Math.PI, 2 * Math.PI);
    pen.stroke();
    fill(pen, colour, bag);
  }
}

/** The name of the shop with its two bags, for signs, bags and counters. */
export function drawShop(pen: Pen, area: Area, ink: string, accent: string, ground?: string): void {
  inside(pen, area, ({ x, y, width, height }) => {
    if (ground) fill(pen, ground, area);
    drawTwins(pen, { x: x + width * 0.2, y: y + height * 0.06, width: width * 0.6, height: height * 0.4 }, ink, accent);
    write(pen, SHOP.name, { x: x + width * 0.06, y: y + height * 0.48, width: width * 0.88, height: height * 0.28 }, { colour: ink, weight: 800 });
    write(pen, SHOP.local, { x: x + width * 0.2, y: y + height * 0.76, width: width * 0.6, height: height * 0.2 }, { colour: accent, weight: 700 });
  });
}
