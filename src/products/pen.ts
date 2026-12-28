import { barcodeBars } from '../labels/barcode.ts';

// Shared tools for drawing everything that is printed: packs, cartons and signs.

/** Both typefaces were made in India for Hindi and Latin letters alike. The second looks like it was written with a marker pen. */
const FONTS = { print: '"Baloo 2"', marker: 'Kalam' } as const;
const WEIGHTS = [700, 800] as const;

export type Pen = CanvasRenderingContext2D;

/** A part of the print, in pixels. */
export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Waits until the letters can be drawn, or everything would be printed in another typeface. */
export async function loadFonts(text: string): Promise<void> {
  const letters = [...new Set(text)].join('');
  const needed = [...WEIGHTS.map((weight) => `${weight} 40px ${FONTS.print}`), `700 40px ${FONTS.marker}`];
  await Promise.all(needed.map((font) => document.fonts.load(font, letters)));
}

/** Bars with whole pixels, so they stay sharp. They run downwards on narrow packs, as on real ones. */
export function drawBarcode(pen: Pen, code: string, area: Area, format: 'CODE128' | 'EAN13' = 'EAN13'): void {
  const bars = barcodeBars(code, format);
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

export interface Writing {
  colour: string;
  weight: (typeof WEIGHTS)[number];
  /** The most lines to split the text into. */
  lines?: number;
  align?: 'center' | 'right';
  by?: keyof typeof FONTS;
}

/** Writes text as large as fits in the area. */
export function write(pen: Pen, text: string, area: Area, { colour, weight, lines = 1, align = 'center', by = 'print' }: Writing): void {
  const LINE = 1.05;
  const widthAt100 = (words: string): number => pen.measureText(words).width;
  pen.font = `${weight} 100px ${FONTS[by]}`;

  let best = { size: 0, rows: [text] };
  for (let count = 1; count <= lines; count++) {
    const rows = splitEvenly(text, count, widthAt100);
    const widest = Math.max(...rows.map(widthAt100));
    const size = Math.min((100 * area.width) / widest, area.height / (rows.length * LINE));
    if (size > best.size) best = { size, rows };
  }

  pen.font = `${weight} ${best.size}px ${FONTS[by]}`;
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

export function shrink({ x, y, width, height }: Area, across: number, down: number): Area {
  return {
    x: x + width * across,
    y: y + height * down,
    width: width * (1 - 2 * across),
    height: height * (1 - 2 * down),
  };
}

export function fill(pen: Pen, colour: string, { x, y, width, height }: Area): void {
  pen.fillStyle = colour;
  pen.fillRect(x, y, width, height);
}

/** Draws something that can't spill over the edges of its area. */
export function inside(pen: Pen, area: Area, draw: (area: Area) => void): void {
  pen.save();
  pen.beginPath();
  pen.rect(area.x, area.y, area.width, area.height);
  pen.clip();
  draw(area);
  pen.restore();
}
