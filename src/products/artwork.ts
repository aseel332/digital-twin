import { barcodeBars } from '../labels/barcode.ts';
import { packOf } from './catalogue.ts';
import { drawPicture } from './pictures.ts';
import { printLayout, type Panel } from './print-layout.ts';
import { seededRandom } from '../random.ts';
import type { Product } from './types.ts';

/** Baloo 2, a typeface made in India for Hindi and Latin letters alike. */
const FONT = '"Baloo 2"';
const WEIGHTS = [700, 800] as const;

const PAPER = '#fffdf6';
const SMALL_PRINT = 'Made-up product for a simulation. Not for sale. Store in a cool and dry place, away from sunlight.';

type Pen = CanvasRenderingContext2D;
/** A part of the print, in pixels. */
type Area = Panel;

/** Waits until the letters can be drawn, or the packs would be printed in another typeface. */
export async function loadFonts(products: Product[]): Promise<void> {
  const letters = [...new Set(products.flatMap((product) => [...product.name, ...product.localName, '₹']))].join('');
  await Promise.all(WEIGHTS.map((weight) => document.fonts.load(`${weight} 40px ${FONT}`, letters)));
}

/** Draws everything printed on a product in a square of `size` pixels. */
export function drawPrint(pen: Pen, product: Product, size: number): void {
  const layout = printLayout(product);
  const area = ({ x, y, width, height }: Panel): Area => ({
    x: x * size,
    y: y * size,
    width: width * size,
    height: height * size,
  });
  // Covers the gaps between panels too, so no other colour shows at the edges.
  fill(pen, product.colours.main, { x: 0, y: 0, width: size, height: size });

  if (layout.kind === 'box') {
    inside(pen, area(layout.front), (front) => drawFront(pen, product, front));
    inside(pen, area(layout.side), (side) => drawInformation(pen, product, side));
    inside(pen, area(layout.top), (top) => drawTitle(pen, product, top));
    return;
  }
  if (layout.kind === 'packet') {
    inside(pen, area(layout.front), (front) => drawPacketFront(pen, product, front));
    inside(pen, area(layout.back), (back) => {
      drawInformation(pen, product, shrink(back, 0.12, 0.14));
      drawSeals(pen, back);
    });
    return;
  }
  inside(pen, area(layout.wrap), (wrap) => {
    // The front takes up less than half, so it can be seen in one look.
    const front = Math.min(wrap.width * 0.38, wrap.height * 2.6);
    const back = Math.min(wrap.width * 0.4, wrap.height * 1.2);
    drawFront(pen, product, { ...wrap, x: wrap.x + (wrap.width - front) / 2, width: front }, wrap);
    // The label's ends meet at the back, so half of the information goes on each end.
    for (const x of [wrap.x - back / 2, wrap.x + wrap.width - back / 2]) {
      drawInformation(pen, product, { ...wrap, x, width: back });
    }
  });
  inside(pen, area(layout.lid), (lid) => drawTitle(pen, product, lid));
}

/** The sides of a packet curve away and its ends are sealed, so the design keeps to the middle. */
function drawPacketFront(pen: Pen, product: Product, area: Area): void {
  drawFront(pen, product, shrink(area, 0.1, 0.07), area);
  drawSeals(pen, area);
}

/** The crimped strips at both ends, with fine ridges across them. */
function drawSeals(pen: Pen, { x, y, width, height }: Area): void {
  const strip = height * 0.045;
  const ridge = strip / 5;
  for (const top of [y, y + height - strip]) {
    fill(pen, 'rgb(255 255 255 / 16%)', { x, y: top, width, height: strip });
    for (let i = 0; i < 5; i++) {
      fill(pen, 'rgb(0 0 0 / 22%)', { x, y: top + i * ridge, width, height: ridge * 0.4 });
    }
  }
}

/** A window in the film, with the grains or beans inside showing through. */
function drawWindow(pen: Pen, { id, colours, picture }: Product, x: number, y: number, size: number): void {
  const [wide, high] = [size * 1.7, size * 1.05];
  pen.save();
  pen.beginPath();
  pen.roundRect(x - wide / 2, y - high / 2, wide, high, size * 0.2);
  pen.clip();
  fill(pen, colours.body!, { x: x - wide / 2, y: y - high / 2, width: wide, height: high });

  const random = seededRandom(id);
  const [long, short] = GRAINS[picture.kind] ?? GRAINS.sun!;
  for (let i = 0; i < 700; i++) {
    const shade = random();
    pen.fillStyle = shade < 0.5 ? `rgb(60 35 0 / ${4 + shade * 24}%)` : `rgb(255 255 255 / ${shade * 40}%)`;
    pen.beginPath();
    pen.ellipse(
      x + (random() - 0.5) * wide,
      y + (random() - 0.5) * high,
      long * size,
      short * size,
      random() * Math.PI,
      0,
      2 * Math.PI,
    );
    pen.fill();
  }
  pen.restore();
}

/** Half the length and width of what's inside, compared with the window: long rice, big beans or small lentils. */
const GRAINS: Partial<Record<Product['picture']['kind'], [long: number, short: number]>> = {
  grain: [0.05, 0.013],
  bean: [0.06, 0.038],
  sun: [0.028, 0.024],
};

/** The front: brand, name, picture, quantity and the green mark for vegetarian food. */
function drawFront(pen: Pen, product: Product, area: Area, background = area): void {
  const { brand, name, localName, colours, picture, net, food } = product;
  const { x, y, width, height } = area;
  drawBackground(pen, product, background);

  const wide = width > height * 1.5;
  const pad = Math.min(width, height) * 0.07;
  const text = { x: x + pad, width: (wide ? width * 0.64 : width) - 2 * pad };
  const ink = inkOn(colours.main);

  // The brand, on a flag that hangs from the top edge.
  const flag = wide
    ? { x: x + width * 0.04, y, width: width * 0.5, height: height * 0.26 }
    : { x: x + width * 0.14, y, width: width * 0.72, height: height * 0.15 };
  pen.fillStyle = colours.accent;
  pen.beginPath();
  pen.roundRect(flag.x, flag.y - pad, flag.width, flag.height + pad, pad);
  pen.fill();
  write(pen, brand.toUpperCase(), shrink(flag, 0.06, 0.1), { colour: inkOn(colours.accent), weight: 800 });

  const names = wide ? { top: 0.3, height: 0.34 } : { top: 0.18, height: 0.27 };
  const nameSpace = { ...text, y: y + height * names.top, height: height * names.height };
  write(pen, name, nameSpace, { colour: ink, weight: 800, lines: 3 });
  const local = wide ? { top: 0.64, height: 0.2 } : { top: 0.45, height: 0.11 };
  const localSpace = { ...text, y: y + height * local.top, height: height * local.height };
  write(pen, localName, localSpace, { colour: ink, weight: 700 });

  const spot = wide
    ? { x: x + width * 0.8, y: y + height * 0.5, size: Math.min(width * 0.34, height * 0.8) }
    : { x: x + width / 2, y: y + height * 0.73, size: Math.min(width * 0.62, height * 0.32) };
  pen.fillStyle = 'rgb(255 255 255 / 22%)';
  pen.beginPath();
  pen.arc(spot.x, spot.y, spot.size * 0.6, 0, 2 * Math.PI);
  pen.fill();
  // Bottles and jars have a body colour too, but there it is the glass around the label.
  if (packOf(product).shape === 'packet' && colours.body) drawWindow(pen, product, spot.x, spot.y, spot.size);
  else drawPicture(pen, picture, spot.x, spot.y, spot.size);

  const strip = Math.min(width, height) * 0.1;
  const bottom = y + height - strip - pad * 0.7;
  if (food) drawGreenMark(pen, x + pad, bottom, strip);
  const quantity = wide
    ? { x: x + width * 0.3, y: bottom, width: width * 0.3 - pad, height: strip }
    : { x: x + width * 0.45, y: bottom, width: width * 0.55 - pad, height: strip };
  write(pen, `NET ${net}`, quantity, { colour: inkOn(colours.main), weight: 700, align: 'right' });
}

/** Rays, waves or stripes, chosen by brand, so a brand's products look related. */
function drawBackground(pen: Pen, { brand, colours }: Product, area: Area): void {
  const { x, y, width, height } = area;
  const style = [...brand].reduce((sum, letter) => sum + letter.codePointAt(0)!, 0) % 3;
  pen.save();
  pen.fillStyle = colours.accent;
  if (style === 0) {
    pen.globalAlpha = 0.16;
    const [middle, centre, far] = [x + width / 2, y + height * 0.73, Math.hypot(width, height)];
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6;
      pen.beginPath();
      pen.moveTo(middle, centre);
      pen.lineTo(middle + far * Math.cos(angle), centre + far * Math.sin(angle));
      pen.lineTo(middle + far * Math.cos(angle + 0.26), centre + far * Math.sin(angle + 0.26));
      pen.fill();
    }
  } else if (style === 1) {
    for (const [alpha, level] of [[0.35, 0.6], [0.6, 0.68]] as const) {
      pen.globalAlpha = alpha;
      pen.beginPath();
      pen.moveTo(x, y + height);
      // Whole waves, so the pattern meets itself around a bottle.
      for (let i = 0; i <= 48; i++) {
        pen.lineTo(x + (width * i) / 48, y + height * (level + 0.04 * Math.sin((i / 48) * 4 * Math.PI)));
      }
      pen.lineTo(x + width, y + height);
      pen.fill();
    }
  } else {
    pen.globalAlpha = 0.85;
    pen.fillRect(x, y + height * 0.955, width, height * 0.045);
    pen.globalAlpha = 0.14;
    const step = height * 0.16;
    for (let start = x - height; start < x + width; start += 2 * step) {
      pen.beginPath();
      pen.moveTo(start, y + height);
      pen.lineTo(start + height, y);
      pen.lineTo(start + height + step, y);
      pen.lineTo(start + step, y + height);
      pen.fill();
    }
  }
  pen.restore();
}

/** The side: what's inside, the price and the barcode. */
function drawInformation(pen: Pen, product: Product, area: Area): void {
  fill(pen, product.colours.main, area);
  const paper = shrink(area, 0.07, 0.05);
  fill(pen, PAPER, paper);
  const { x, y, width, height } = shrink(paper, 0.07, 0.03);
  const ink = { colour: '#222222', weight: 700 } as const;

  write(pen, product.name, { x, y, width, height: height * 0.12 }, { ...ink, weight: 800, lines: 2 });
  write(pen, `MRP ₹${product.price}`, { x, y: y + height * 0.13, width, height: height * 0.1 }, ink);
  write(pen, SMALL_PRINT, { x, y: y + height * 0.24, width, height: height * 0.26 }, { ...ink, lines: 8 });

  // A table with a line per fact, as on every real pack.
  pen.fillStyle = 'rgb(0 0 0 / 55%)';
  for (let row = 0; row < 5; row++) pen.fillRect(x, y + height * (0.53 + row * 0.03), width, Math.max(1, height * 0.004));

  drawBarcode(pen, product.barcode, { x, y: y + height * 0.68, width, height: height * 0.32 });
}

/** Bars with whole pixels, so they stay sharp. They run downwards on narrow packs, as on real ones. */
function drawBarcode(pen: Pen, code: string, area: Area): void {
  const bars = barcodeBars(code, 'EAN13');
  const upright = area.height > area.width;
  const [long, short] = upright ? [area.height, area.width] : [area.width, area.height];
  const bar = Math.max(1, Math.floor(long / (bars.length + 14)));
  const start = Math.round((long - bar * bars.length) / 2);
  pen.fillStyle = '#000000';
  for (let i = 0; i < bars.length; i++) {
    if (bars[i] !== '1') continue;
    const along = start + i * bar;
    const across = Math.round(short * 0.08);
    const length = Math.round(short * 0.84);
    if (upright) pen.fillRect(Math.round(area.x) + across, Math.round(area.y) + along, length, bar);
    else pen.fillRect(Math.round(area.x) + along, Math.round(area.y) + across, bar, length);
  }
}

/** The top of a box or lid: the brand and name, small enough to read at a glance. */
function drawTitle(pen: Pen, { brand, name, colours }: Product, area: Area): void {
  fill(pen, colours.cap ?? colours.main, area);
  const colour = inkOn(colours.cap ?? colours.main);
  const { x, y, width, height } = shrink(area, 0.14, 0.16);
  write(pen, brand.toUpperCase(), { x, y, width, height: height * 0.36 }, { colour, weight: 700 });
  write(pen, name, { x, y: y + height * 0.38, width, height: height * 0.62 }, { colour, weight: 800, lines: 2 });
}

/** The mark that vegetarian food must carry in India: a green dot in a green square. */
function drawGreenMark(pen: Pen, x: number, y: number, size: number): void {
  fill(pen, '#ffffff', { x, y, width: size, height: size });
  pen.strokeStyle = pen.fillStyle = '#0a8a2a';
  pen.lineWidth = size * 0.1;
  pen.strokeRect(x + size * 0.1, y + size * 0.1, size * 0.8, size * 0.8);
  pen.beginPath();
  pen.arc(x + size / 2, y + size / 2, size * 0.23, 0, 2 * Math.PI);
  pen.fill();
}

interface Writing {
  colour: string;
  weight: (typeof WEIGHTS)[number];
  /** The most lines to split the text into. */
  lines?: number;
  align?: 'center' | 'right';
}

/** Writes text as large as fits in the area. */
function write(pen: Pen, text: string, area: Area, { colour, weight, lines = 1, align = 'center' }: Writing): void {
  const LINE = 1.05;
  const widthAt100 = (words: string): number => pen.measureText(words).width;
  pen.font = `${weight} 100px ${FONT}`;

  let best = { size: 0, rows: [text] };
  for (let count = 1; count <= lines; count++) {
    const rows = splitEvenly(text, count, widthAt100);
    const widest = Math.max(...rows.map(widthAt100));
    const size = Math.min((100 * area.width) / widest, area.height / (rows.length * LINE));
    if (size > best.size) best = { size, rows };
  }

  pen.font = `${weight} ${best.size}px ${FONT}`;
  pen.fillStyle = colour;
  pen.textAlign = align;
  pen.textBaseline = 'middle';
  const x = align === 'center' ? area.x + area.width / 2 : area.x + area.width;
  const middle = area.y + area.height / 2;
  best.rows.forEach((row, index) => {
    // This typeface sits a little high, so it is moved down to look centred.
    const y = middle + (index - (best.rows.length - 1) / 2 + 0.06) * best.size * LINE;
    pen.fillText(row, x, y);
  });
}

/** Splits text into lines of about the same width, without breaking words. */
function splitEvenly(text: string, count: number, widthOf: (text: string) => number): string[] {
  const words = text.split(' ');
  const wanted = widthOf(text) / count;
  const rows: string[] = [];
  let row = '';
  for (const word of words) {
    const longer = row ? `${row} ${word}` : word;
    const closer = Math.abs(widthOf(longer) - wanted) <= Math.abs(widthOf(row) - wanted);
    if (row && !closer && rows.length < count - 1) {
      rows.push(row);
      row = word;
    } else row = longer;
  }
  return [...rows, row];
}

/** Black or white, whichever is easier to read on a colour. */
export function inkOn(colour: string): string {
  const [red, green, blue] = [1, 3, 5].map((start) => (parseInt(colour.slice(start, start + 2), 16) / 255) ** 2.2);
  const brightness = 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
  return brightness > 0.25 ? '#1d1712' : '#ffffff';
}

function shrink({ x, y, width, height }: Area, across: number, down: number): Area {
  return {
    x: x + width * across,
    y: y + height * down,
    width: width * (1 - 2 * across),
    height: height * (1 - 2 * down),
  };
}

function fill(pen: Pen, colour: string, { x, y, width, height }: Area): void {
  pen.fillStyle = colour;
  pen.fillRect(x, y, width, height);
}

/** Draws something that can't spill over the edges of its area. */
function inside(pen: Pen, area: Area, draw: (area: Area) => void): void {
  pen.save();
  pen.beginPath();
  pen.rect(area.x, area.y, area.width, area.height);
  pen.clip();
  draw(area);
  pen.restore();
}
