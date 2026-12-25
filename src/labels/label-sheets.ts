import { drawShelfLabel, LABEL_PIXELS } from './shelf-label.ts';

/** Many labels printed on square sheets, which a graphics card can hold as one texture. */
export interface LabelSheets {
  size: number;
  sheets: number;
  /** Brightness values, sheet after sheet. */
  pixels: Uint8Array;
  places: LabelPlace[];
}

/** Where a label is: its sheet, and its top left corner in pixels. */
export interface LabelPlace {
  sheet: number;
  x: number;
  y: number;
}

/** Sheet sizes in pixels. All WebGL 2 graphics cards can hold the largest. */
const SHEET_SIZES = [1024, 2048] as const;

export function printLabels(codes: string[]): LabelSheets {
  const { width, height } = LABEL_PIXELS;
  const fitOn = (size: number): number => Math.floor(size / width) * Math.floor(size / height);
  // The labels of a single bay don't need a large sheet.
  const size = SHEET_SIZES.find((size) => fitOn(size) >= codes.length) ?? SHEET_SIZES[1];
  const columns = Math.floor(size / width);
  const perSheet = fitOn(size);
  const sheets = Math.max(1, Math.ceil(codes.length / perSheet));
  const pixels = new Uint8Array(size * size * sheets).fill(255);

  const places = codes.map((code, index): LabelPlace => {
    const place = {
      sheet: Math.floor(index / perSheet),
      x: (index % columns) * width,
      y: Math.floor((index % perSheet) / columns) * height,
    };
    const label = drawShelfLabel(code);
    const start = place.sheet * size * size + place.y * size + place.x;
    for (let row = 0; row < height; row++) {
      pixels.set(label.subarray(row * width, (row + 1) * width), start + row * size);
    }
    return place;
  });
  return { size, sheets, pixels, places };
}
