import type { Position, Rotation, Size } from '../layout/types.ts';

/** The shape of data/heaps.json, which `npm run produce` works out. Lengths are in metres. */
export type HeapList = Record<string, ProduceHeaps>;

/** The skins of all kinds are side by side in public/textures/produce.webp, in rows of this many. */
export const SHEET_COLUMNS = 7;
/** The width and height of each one. */
export const SHEET_PIXELS = 512;

/** One kind of fruit or vegetable, and every simulated heap of it. */
export interface ProduceHeaps {
  /** Of a typical piece, as its model lies. */
  size: Size;
  /** From 0 for a mirror to 1 for chalk. */
  roughness: number;
  /** What each piece is packed in, if anything: clear film or a net. */
  cover?: 'film' | 'net';
  /** Whether the heaps fit a blue bin or a shelf without one. */
  kept: 'bin' | 'shelf';
  heaps: number[][][];
}

/** One piece in a heap. The heap lies around x = 0 and y = 0, with y towards the front. */
export interface HeapedPiece {
  /** The middle of the piece. */
  place: Position;
  rotation: Rotation;
  /** How much bigger it is than usual. */
  scale: number;
  /** The pieces it lies on, by their place in the list. */
  on: number[];
}

/** Each piece is saved as one short list of numbers, because there are thousands. */
export function writePiece({ place, rotation, scale, on }: HeapedPiece): number[] {
  const rounded = (value: number, digits: number): number => Number(value.toFixed(digits)) || 0;
  return [
    ...[place.x, place.y, place.up].map((value) => rounded(value, 4)),
    ...[rotation.x, rotation.y, rotation.up, rotation.w].map((value) => rounded(value, 4)),
    rounded(scale, 3),
    ...on,
  ];
}

export function readPiece(numbers: number[]): HeapedPiece {
  const [x, y, up, turnX, turnY, turnUp, w, scale, ...on] = numbers as [number, number, number, number, number, number, number, number, ...number[]];
  // Rounding makes it a little longer or shorter than one.
  const length = Math.hypot(turnX, turnY, turnUp, w);
  return {
    place: { x, y, up },
    rotation: { x: turnX / length, y: turnY / length, up: turnUp / length, w: w / length },
    ...{ scale, on },
  };
}
