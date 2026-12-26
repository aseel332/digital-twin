import type { Position, Size } from '../layout/types.ts';

/** The shape of data/piles.json, which `npm run packets` works out. Lengths are in metres. */
export type PileList = Record<string, PacketPiles>;

/** Every simulated pile of one kind of packet. */
export interface PacketPiles {
  /** A typical full packet, standing up. */
  size: Size;
  /** Squares in each sheet of film, from left to right and from top to bottom. */
  grid: { columns: number; rows: number };
  /** Packets that others lie on come first, so any number can be left off the end. */
  piles: PiledPacket[][];
}

/**
 * One packet in a pile, lying on its back with its top away from the shelf's
 * front. The pile stands around x = 0 and y = 0, with y towards the front.
 */
export interface PiledPacket {
  /** The name of its model in packets.glb. */
  model: string;
  /** Below its middle, at the height of its lowest point. The rest is measured from here. */
  base: Position;
  low: Position;
  high: Position;
  /** The middle of its front, facing up. */
  front: Position;
  /** The middle of the seal at its top. */
  seal: Position;
  /** The packets it lies on, by their place in the list. */
  on: number[];
}

/** Rows of squares in the flat seal at each end of a packet. */
export const SEAL_ROWS = 1;

/**
 * The triangles of a packet's model, anticlockwise from outside. The front
 * sheet comes first and then the back, each with every column and row of
 * points, row by row from the top left. A bigger step leaves out points
 * between the seals, for simpler models.
 */
export function packetTriangles({ columns, rows }: PacketPiles['grid'], step = 1): number[] {
  const every = (from: number, to: number): number[] =>
    Array.from({ length: Math.ceil((to - from) / step) + 1 }, (_, i) => Math.min(from + i * step, to));
  const across = every(0, columns);
  const down = [0, ...every(SEAL_ROWS, rows - SEAL_ROWS), rows];
  const point = (column: number, row: number): number => row * (columns + 1) + column;

  const front = down.slice(1).flatMap((lower, j) =>
    across.slice(1).flatMap((right, i) => {
      const [a, b] = [point(across[i]!, down[j]!), point(right, down[j]!)];
      const [d, c] = [point(across[i]!, lower), point(right, lower)];
      return [[a, d, c], [a, c, b]] as const;
    }),
  );
  const sheet = (columns + 1) * (rows + 1);
  const back = front.map(([a, b, c]) => [a + sheet, c + sheet, b + sheet] as const);
  return [...front, ...back].flat();
}
