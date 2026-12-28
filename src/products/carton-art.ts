import type { Size } from '../layout/types.ts';
import { seededRandom } from '../random.ts';
import { drawBarcode, fill, inside, shrink, write, type Area, type Pen } from './pen.ts';
import type { Panel } from './print-layout.ts';
import type { Product } from './types.ts';

const KRAFT = '#cdb492';
/** One dark ink, straight on the cardboard. */
const INK = '#3b2a1c';
const TAPE = 'rgb(196 158 104 / 80%)';
const PAPER = '#f7f6f1';
/** Corrugated plastic. */
const BIN_BLUE = '#2456c8';

/** In metres. */
const TAPE_WIDTH = 0.048;
const TAPE_END = 0.06;
const STICKER = { width: 0.09, height: 0.055 } as const;
/** Width of a sticker in bars, with the white space that every barcode needs around it. */
const STICKER_BARS = 115;

/** Where each side of a carton is on its square print, from 0 to 1. Everything is to scale. */
export interface CartonPrint {
  front: Panel;
  side: Panel;
  top: Panel;
  /** Bare cardboard, for the parts that are not printed. */
  plain: Panel;
}

export function cartonPrint({ width, depth, height }: Size): CartonPrint {
  const scale = 1 / Math.max(width + depth, height + depth);
  const panel = (x: number, y: number, wide: number, high: number): Panel => ({
    x: x * scale,
    y: y * scale,
    width: wide * scale,
    height: high * scale,
  });
  return {
    front: panel(0, 0, width, height),
    side: panel(width, 0, depth, height),
    top: panel(0, height, width, depth),
    plain: panel(width, height, depth, depth),
  };
}

/** Bare cardboard: brown paper with fibres and faint ridges. */
export function drawKraft(pen: Pen, size: number): void {
  fill(pen, KRAFT, { x: 0, y: 0, width: size, height: size });
  const random = seededRandom('kraft');
  for (let x = 0; x < size; x += 4) fill(pen, 'rgb(60 35 10 / 5%)', { x, y: 0, width: 2, height: size });
  for (let i = 0; i < size * 5; i++) {
    const long = (0.004 + 0.012 * random()) * size;
    fill(pen, random() < 0.5 ? 'rgb(60 35 10 / 12%)' : 'rgb(255 235 200 / 12%)', {
      ...{ x: random() * size, y: random() * size },
      ...(random() < 0.5 ? { width: long, height: 1 } : { width: 1, height: long }),
    });
  }
}

/** Plain colours for things that are made of many small parts. */
export const COLOUR_CHART = {
  red: '#c4302b', green: '#2f9b4a', blue: '#2766b8', yellow: '#e3b21f', pink: '#d8588f', black: '#26272a',
  steel: '#a9aeb2', string: '#d9d2bd', straw: '#cfae66', grass: '#b8944a', husk: '#dcc588', cotton: '#e9e6dd', wool: '#d6d1c4',
} as const;

const CHART_SIDE = Math.ceil(Math.sqrt(Object.keys(COLOUR_CHART).length));

/** The middle of a colour on the chart, from 0 to 1 across and down it. */
export function colourPanel(colour: keyof typeof COLOUR_CHART): { x: number; y: number } {
  const index = Object.keys(COLOUR_CHART).indexOf(colour);
  return { x: ((index % CHART_SIDE) + 0.5) / CHART_SIDE, y: (Math.floor(index / CHART_SIDE) + 0.5) / CHART_SIDE };
}

export function drawColours(pen: Pen, size: number): void {
  const side = size / CHART_SIDE;
  Object.values(COLOUR_CHART).forEach((colour, i) => {
    fill(pen, colour, { x: (i % CHART_SIDE) * side, y: Math.floor(i / CHART_SIDE) * side, width: side, height: side });
  });
}

/** How the print with rough planks is divided: one strip for each plank, with this length of wood in metres. */
export const WOOD = { strips: 8, length: 1.2 } as const;

/** Rough pine planks, side by side, that have been outdoors and under many wheels. */
export function drawWood(pen: Pen, size: number): void {
  const random = seededRandom('wood');
  const high = size / WOOD.strips;
  for (let strip = 0; strip < WOOD.strips; strip++) {
    const plank: Area = { x: 0, y: strip * high, width: size, height: high };
    inside(pen, plank, () => {
      const shade = Math.round((random() - 0.5) * 26);
      fill(pen, `rgb(${181 + shade} ${158 + shade} ${126 + shade})`, plank);
      for (let i = 0; i < 26; i++) {
        const long = (0.2 + 0.8 * random()) * size;
        fill(pen, random() < 0.7 ? 'rgb(78 58 38 / 16%)' : 'rgb(255 236 200 / 16%)', {
          ...{ x: random() * size - long / 3, y: plank.y + random() * high },
          ...{ width: long, height: Math.max(1, (random() * size) / 220) },
        });
      }
      const [knotX, knotY] = [random() * size, plank.y + (0.25 + 0.5 * random()) * high];
      for (const [radius, dark] of [[0.2, 0.18], [0.12, 0.35], [0.06, 0.5]] as const) {
        pen.fillStyle = `rgb(70 40 15 / ${dark})`;
        pen.beginPath();
        pen.ellipse(knotX, knotY, radius * high * 1.7, radius * high, 0, 0, 2 * Math.PI);
        pen.fill();
      }
      // Wheels and shoes leave grey marks.
      for (let i = 0; i < 3; i++) {
        const long = random() * size * 0.3;
        fill(pen, 'rgb(60 60 62 / 10%)', { x: random() * size, y: plank.y + random() * high * 0.6, width: long, height: high * 0.4 });
      }
    });
  }
}

/** The carton that `count` of one product is delivered in. */
export function drawCarton(pen: Pen, product: Product, count: number, carton: Size, size: number): void {
  drawKraft(pen, size);
  const print = cartonPrint(carton);
  const metre = size * (print.front.width / carton.width);
  const area = ({ x, y, width, height }: Panel): Area => ({ x: x * size, y: y * size, width: width * size, height: height * size });
  inside(pen, area(print.front), (front) => drawFront(pen, product, count, front));
  inside(pen, area(print.side), (side) => {
    drawSide(pen, product, count, side, metre);
    // The tape over the top ends a little way down each side.
    fill(pen, TAPE, { x: side.x + (side.width - TAPE_WIDTH * metre) / 2, y: side.y, width: TAPE_WIDTH * metre, height: TAPE_END * metre });
  });
  inside(pen, area(print.top), (top) => {
    const seam = top.y + top.height / 2;
    fill(pen, 'rgb(30 18 8 / 75%)', { ...top, y: seam - 1, height: 2 });
    fill(pen, TAPE, { ...top, y: seam - (TAPE_WIDTH * metre) / 2, height: TAPE_WIDTH * metre });
  });
  // Folded edges are a little worn and dark.
  for (const panel of [print.front, print.side, print.top].map(area)) {
    pen.strokeStyle = 'rgb(50 30 12 / 35%)';
    pen.lineWidth = size / 170;
    pen.strokeRect(panel.x, panel.y, panel.width, panel.height);
  }
}

function drawFront(pen: Pen, product: Product, count: number, area: Area): void {
  const { x, y, width, height } = shrink(area, 0.08, 0.09);
  const ink = { colour: INK, weight: 800 } as const;
  write(pen, product.brand.toUpperCase(), { x, y, width, height: height * 0.36 }, ink);
  write(pen, product.name, { x, y: y + height * 0.38, width, height: height * 0.18 }, { ...ink, weight: 700 });
  write(pen, `${count} × ${product.net}`, { x, y: y + height * 0.58, width: width * 0.4, height: height * 0.14 }, ink);
  drawMarks(pen, { x: x + width * 0.42, y: y + height * 0.72, width: width * 0.58, height: height * 0.28 });
}

function drawSide(pen: Pen, product: Product, count: number, area: Area, metre: number): void {
  const { x, y, width, height } = shrink(area, 0.09, 0.09);
  const ink = { colour: INK, weight: 700 } as const;
  drawMarks(pen, { x, y: y + height * 0.74, width: width * 0.8, height: height * 0.26 });
  write(pen, product.brand.toUpperCase(), { x, y: y + height * 0.2, width: width * 0.62, height: height * 0.24 }, { ...ink, weight: 800 });
  write(pen, `${product.name}, QTY ${count}`, { x, y: y + height * 0.47, width: width * 0.62, height: height * 0.12 }, ink);

  // The barcode is a white sticker, put on by hand, so it is never quite straight.
  const sticker = { width: STICKER.width * metre, height: STICKER.height * metre };
  pen.save();
  pen.translate(x + width - sticker.width * 0.45, y + height * 0.36);
  pen.rotate((seededRandom(product.id)() - 0.5) * 0.16);
  fill(pen, PAPER, { x: -sticker.width / 2, y: -sticker.height / 2, ...sticker });
  // Its bars are thinner than a pixel, so they are drawn large and shrunk.
  const shrunk = sticker.width / STICKER_BARS;
  pen.scale(shrunk, shrunk);
  const tall = sticker.height / shrunk;
  drawBarcode(pen, product.barcode, { x: -STICKER_BARS / 2, y: -tall / 2, width: STICKER_BARS, height: tall });
  pen.restore();
}

/** The marks on every carton: this way up, fragile and keep dry. */
function drawMarks(pen: Pen, area: Area): void {
  const size = Math.min(area.height, area.width / 3.3);
  pen.save();
  pen.strokeStyle = pen.fillStyle = INK;
  pen.lineWidth = size * 0.07;
  pen.lineCap = 'round';
  [drawArrows, drawGlass, drawUmbrella].forEach((draw, index) => {
    pen.save();
    pen.translate(area.x + index * size * 1.15, area.y + area.height - size);
    pen.scale(size, size);
    pen.lineWidth = 0.06;
    pen.strokeRect(0.03, 0.03, 0.94, 0.94);
    draw(pen);
    pen.restore();
  });
  pen.restore();
}

// Each mark is drawn in a square from 0 to 1.

function drawArrows(pen: Pen): void {
  for (const x of [0.32, 0.68]) {
    pen.beginPath();
    pen.moveTo(x, 0.16);
    pen.lineTo(x + 0.14, 0.38);
    pen.lineTo(x - 0.14, 0.38);
    pen.fill();
    pen.fillRect(x - 0.05, 0.36, 0.1, 0.32);
  }
  pen.fillRect(0.16, 0.76, 0.68, 0.07);
}

function drawGlass(pen: Pen): void {
  pen.beginPath();
  pen.moveTo(0.3, 0.16);
  pen.lineTo(0.7, 0.16);
  pen.quadraticCurveTo(0.7, 0.52, 0.54, 0.55);
  pen.lineTo(0.54, 0.78);
  pen.lineTo(0.68, 0.84);
  pen.lineTo(0.32, 0.84);
  pen.lineTo(0.46, 0.78);
  pen.lineTo(0.46, 0.55);
  pen.quadraticCurveTo(0.3, 0.52, 0.3, 0.16);
  pen.fill();
}

function drawUmbrella(pen: Pen): void {
  pen.beginPath();
  pen.arc(0.5, 0.52, 0.32, Math.PI, 0);
  pen.fill();
  pen.beginPath();
  pen.moveTo(0.5, 0.5);
  pen.lineTo(0.5, 0.78);
  pen.arc(0.57, 0.78, 0.07, Math.PI, 0, true);
  pen.stroke();
}

/** A sheet of paper from the office printer. It fills the width of the print. */
export function drawSign(pen: Pen, title: string, bay: string, sign: Size, size: number): void {
  const height = (size * sign.height) / sign.width;
  fill(pen, PAPER, { x: 0, y: 0, width: size, height: size });
  const paper = shrink({ x: 0, y: 0, width: size, height }, 0.07, 0.12);
  const ink = { colour: '#1c1c1c', weight: 700 } as const;
  write(pen, title, { ...paper, height: paper.height * 0.62 }, { ...ink, weight: 800, lines: 2 });
  write(pen, bay, { ...paper, y: paper.y + paper.height * 0.72, height: paper.height * 0.28 }, ink);
}

/** A strip of paper with one name, taped to the edge of a shelf. It fills the width of the print. */
export function drawNameStrip(pen: Pen, name: string, strip: Size, size: number): void {
  const paper = { x: 0, y: 0, width: size, height: (size * strip.height) / strip.width };
  fill(pen, PAPER, { ...paper, height: size });
  write(pen, name, shrink(paper, 0.05, 0.1), { colour: '#141414', weight: 700 });
  for (const x of [0, size * 0.955]) fill(pen, 'rgb(226 216 186 / 45%)', { ...paper, x, width: size * 0.045 });
}

/** Where the front of a bin is on its square print, and a part with nothing written on it. */
export function binPrint({ width }: Size, lip: number): { front: Panel; plain: Panel } {
  const high = lip / width;
  return { front: { x: 0, y: 0, width: 1, height: high }, plain: { x: 0, y: high, width: 1, height: 1 - high } };
}

/** Corrugated plastic with faint ridges. Someone may have written on the front with a marker pen. */
export function drawBin(pen: Pen, name: string | undefined, { front }: ReturnType<typeof binPrint>, size: number): void {
  fill(pen, BIN_BLUE, { x: 0, y: 0, width: size, height: size });
  const ridge = size / 64;
  for (let x = 0; x < size; x += ridge) fill(pen, 'rgb(0 10 60 / 9%)', { x, y: 0, width: ridge / 2, height: size });
  const random = seededRandom(`bin ${name}`);
  for (let i = 0; i < 40; i++) {
    const long = random() * size * 0.2;
    fill(pen, 'rgb(210 225 255 / 10%)', { x: random() * size, y: random() * size, width: long, height: Math.max(1, size / 400) });
  }
  if (!name) return;
  pen.save();
  pen.translate(size * (0.42 + 0.16 * random()), (front.height * size) / 2);
  pen.rotate((random() - 0.5) * 0.12);
  const [wide, high] = [size * 0.62, front.height * size * 0.6];
  write(pen, name, { x: -wide / 2, y: -high / 2, width: wide, height: high }, { colour: '#0b0f1e', weight: 700, by: 'marker' });
  pen.restore();
}

/** Where each part of a weighing scale is on its square print. */
export const SCALE_PRINT = {
  body: { x: 0, y: 0, width: 1, height: 0.2 },
  tray: { x: 0, y: 0.2, width: 1, height: 0.5 },
  panel: { x: 0, y: 0.7, width: 1, height: 0.3 },
} as const satisfies Record<string, Panel>;

/** A shop scale: a plastic body, a brushed steel tray, and a panel with green numbers and keys. */
export function drawScale(pen: Pen, size: number): void {
  const area = ({ x, y, width, height }: Panel): Area => ({ x: x * size, y: y * size, width: width * size, height: height * size });
  fill(pen, '#e8e6df', { x: 0, y: 0, width: size, height: size });
  const random = seededRandom('scale');
  inside(pen, area(SCALE_PRINT.tray), (tray) => {
    fill(pen, '#b9bdc0', tray);
    for (let i = 0; i < 160; i++) {
      const shade = random() < 0.5 ? 'rgb(255 255 255 / 14%)' : 'rgb(40 45 50 / 10%)';
      fill(pen, shade, { x: tray.x, y: tray.y + random() * tray.height, width: tray.width, height: Math.max(1, size / 500) });
    }
  });
  inside(pen, area(SCALE_PRINT.panel), (panel) => {
    fill(pen, '#d9d8d2', panel);
    ['WEIGHT kg', 'PRICE / kg', 'TOTAL ₹'].forEach((title, index) => {
      const window: Area = { x: size * (0.04 + index * 0.24), y: panel.y + panel.height * 0.2, width: size * 0.22, height: panel.height * 0.32 };
      write(pen, title, { ...window, y: panel.y + panel.height * 0.05, height: panel.height * 0.13 }, { colour: '#33383c', weight: 700 });
      fill(pen, '#0d1a12', window);
      write(pen, index === 0 ? '0.000' : '0.00', shrink(window, 0.08, 0.05), { colour: '#46f08a', weight: 700, align: 'right' });
    });
    for (let key = 0; key < 14; key++) {
      const [column, row] = [key % 7, Math.floor(key / 7)];
      fill(pen, key === 6 ? '#c8452e' : '#3f6fae', {
        ...{ x: size * (0.05 + column * 0.1), y: panel.y + panel.height * (0.6 + row * 0.18) },
        ...{ width: size * 0.08, height: panel.height * 0.13 },
      });
    }
    write(pen, 'TOLVIK', { x: size * 0.78, y: panel.y + panel.height * 0.28, width: size * 0.18, height: panel.height * 0.24 }, { colour: '#1e3f7a', weight: 800 });
  });
}
