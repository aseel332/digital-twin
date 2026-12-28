import { create as createQrCode } from 'qrcode';
import { barcodeBars } from './barcode.ts';
import { LETTER, letterDots } from './font.ts';

/**
 * A shelf label laid out like the real ones: a barcode with the code printed
 * below it, and a QR code on the right. One pixel is a third of a millimetre,
 * which is also the thinnest bar of the barcode.
 */
export const LABEL_PIXELS = { width: 300, height: 100 } as const;

const BARCODE = { x: 10, y: 8, height: 46 } as const;
const TEXT = { y: 68, dot: 2 } as const;
/** Pigeonholes only have a large number, because people look for it from a few steps away. */
const NUMBER = { middle: 100, y: 12, dot: 11 } as const;
const QR = { x: 208, y: 8, dot: 4 } as const;

const PAPER = 255;
const INK = 0;

/** Draws the label of a shelf location, or of a pigeonhole such as P-047, as brightness values, row by row from the top left. */
export function drawLabel(code: string): Uint8Array {
  const { width, height } = LABEL_PIXELS;
  const pixels = new Uint8Array(width * height).fill(PAPER);
  const print: Print = (x, y, across, down) => {
    for (let row = y; row < y + down; row++) pixels.fill(INK, row * width + x, row * width + x + across);
  };
  const number = /^P-0*(\d+)$/.exec(code)?.[1];
  if (number) printLetters(print, number, NUMBER.middle, NUMBER.y, NUMBER.dot);
  else printBarcode(print, code);
  printQrCode(print, code);
  return pixels;
}

type Print = (x: number, y: number, across: number, down: number) => void;

function printBarcode(print: Print, code: string): void {
  const bars = barcodeBars(code, 'CODE128');
  if (bars.length > QR.x - BARCODE.x - 8) throw new Error(`"${code}" doesn't fit on a shelf label`);
  for (let i = 0; i < bars.length; i++) {
    if (bars[i] === '1') print(BARCODE.x + i, BARCODE.y, 1, BARCODE.height);
  }

  printLetters(print, code, BARCODE.x + bars.length / 2, TEXT.y, TEXT.dot);
}

function printLetters(print: Print, text: string, middle: number, top: number, dot: number): void {
  const step = (LETTER.width + 1) * dot;
  const start = Math.round(middle - (text.length * step) / 2);
  [...text].forEach((letter, index) => {
    letterDots(letter).forEach((row, down) =>
      row.forEach((inked, across) => {
        if (inked) print(start + index * step + across * dot, top + down * dot, dot, dot);
      }),
    );
  });
}

function printQrCode(print: Print, code: string): void {
  const { modules } = createQrCode(code, { errorCorrectionLevel: 'Q' });
  for (let row = 0; row < modules.size; row++) {
    for (let column = 0; column < modules.size; column++) {
      if (modules.get(row, column)) print(QR.x + column * QR.dot, QR.y + row * QR.dot, QR.dot, QR.dot);
    }
  }
}
