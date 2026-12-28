import {
  BinaryBitmap,
  Code128Reader,
  DecodeHintType,
  GlobalHistogramBinarizer,
  QRCodeReader,
  RGBLuminanceSource,
  type Reader,
} from '@zxing/library';
import { describe, expect, it } from 'vitest';
import { letterDots, LETTER } from '../../src/labels/font.ts';
import { printLabels } from '../../src/labels/label-sheets.ts';
import { drawLabel, LABEL_PIXELS } from '../../src/labels/shelf-label.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { pigeonholeLocations } from '../../src/layout/pigeonholes.ts';
import { rackBays, shelfLocations } from '../../src/layout/racks.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { allNodes, buildTree } from '../../src/layout/tree.ts';

const { width, height } = LABEL_PIXELS;
const codes = rackBays(allNodes(buildTree(layout)))
  .flatMap((bay) => shelfLocations(bay, layout.racks))
  .map((location) => location.code);

/** Reads the part of a label from `x` onwards, with some of the shelf around it. */
function scan(reader: Reader, label: Uint8Array, x: number, hint: DecodeHintType): string {
  const border = 12;
  const [across, down] = [width - x + 2 * border, height + 2 * border];
  const picture = new Uint8ClampedArray(across * down).fill(255);
  for (let row = 0; row < height; row++) {
    picture.set(label.subarray(row * width + x, (row + 1) * width), (row + border) * across + border);
  }
  const bitmap = new BinaryBitmap(new GlobalHistogramBinarizer(new RGBLuminanceSource(picture, across, down)));
  try {
    return reader.decode(bitmap, new Map([[hint, true]])).getText();
  } catch {
    return 'unreadable';
  }
}

describe('shelf labels', () => {
  const printed = printLabels(codes);

  function cutOut(index: number): Uint8Array {
    const { sheet, x, y } = printed.places[index]!;
    const label = new Uint8Array(width * height);
    for (let row = 0; row < height; row++) {
      const start = (sheet * printed.size + y + row) * printed.size + x;
      label.set(printed.pixels.subarray(start, start + width), row * width);
    }
    return label;
  }

  it('scan as their own location, for every shelf in the store', () => {
    const [qr, bars] = [new QRCodeReader(), new Code128Reader()];
    const wrong = codes.filter((code, index) => {
      const label = cutOut(index);
      // This library can't find 1 in 100 QR codes that a phone can, so it is
      // given only the QR code, and reads it without searching.
      const fromQr = scan(qr, label, 200, DecodeHintType.PURE_BARCODE);
      return fromQr !== code || scan(bars, label, 0, DecodeHintType.TRY_HARDER) !== code;
    });
    expect(codes).toHaveLength(1899);
    expect(wrong).toEqual([]);
  });

  it('never share a place on a sheet', () => {
    const overlaps = printed.places.filter((a, index) =>
      printed.places.slice(index + 1).some((b) => {
        return a.sheet === b.sheet && Math.abs(a.x - b.x) < width && Math.abs(a.y - b.y) < height;
      }),
    );
    expect(overlaps).toEqual([]);
    expect(printed.pixels).toHaveLength(printed.size ** 2 * printed.sheets);
    for (const { sheet, x, y } of printed.places) {
      expect(sheet).toBeLessThan(printed.sheets);
      expect(x + width).toBeLessThanOrEqual(printed.size);
      expect(y + height).toBeLessThanOrEqual(printed.size);
    }
  });

  it('use one small sheet for a single bay', () => {
    expect(printLabels(codes.slice(0, 18))).toMatchObject({ size: 1024, sheets: 1 });
    expect(printLabels([])).toMatchObject({ sheets: 1, places: [] });
  });

  it('have a large number and a QR code for each pigeonhole', () => {
    const labels = pigeonholeLocations(openScene(layout)!.pigeonholes);
    const reader = new QRCodeReader();
    const [first, last] = [labels[0]!.code, labels.at(-1)!.code];
    expect([first, last]).toEqual(['P-001', 'P-090']);
    for (const { code } of labels) expect(scan(reader, drawLabel(code), 200, DecodeHintType.PURE_BARCODE)).toBe(code);
    const rows = Array.from({ length: height }, (_, row) => drawLabel('P-008').subarray(row * width, row * width + 200).includes(0));
    // At 3 pixels to a millimetre, it is more than 2 cm high.
    expect(rows.filter(Boolean).length).toBeGreaterThan(60);
  });

  it('refuse a code that is too long, or that the font has no letters for', () => {
    expect(() => drawLabel('L0-A1-002-03-C-AND-MORE')).toThrow();
    expect(() => drawLabel('L0-Q1')).toThrow('"Q"');
  });
});

describe('letterDots', () => {
  it('has a different letter of the right size for everything in a code', () => {
    const letters = [...new Set(codes.join(''))];
    const drawn = letters.map((letter) => letterDots(letter));
    for (const dots of drawn) {
      expect(dots).toHaveLength(LETTER.height);
      for (const row of dots) expect(row).toHaveLength(LETTER.width);
    }
    expect(new Set(drawn.map((dots) => JSON.stringify(dots))).size).toBe(letters.length);
  });
});
