import { SEAL_ROWS } from '../../src/products/piles.ts';
import type { FilmDesign } from '../../src/products/types.ts';

/** A flat, sealed packet before it is filled: two sheets of film joined at every edge. */
export interface Film {
  points: FilmPoint[];
  /** Neighbouring points, which can't move further apart. */
  threads: Link[];
  /** Points two apart, which keep the film from folding too sharply. */
  folds: Link[];
  /** Opposite points of the two sheets, which can't move further apart than the contents are thick. */
  across: Link[];
  /** Corners of each triangle of the bag, without its seals, anticlockwise from outside. */
  triangles: Uint32Array;
  /** What it holds, in cubic metres. */
  volume: number;
  /** How close points of two layers of film can get. */
  gap: number;
  /**
   * How far the outside is from the points. Layers settle with the points of one
   * between those of the other, so this is a little less than half the gap.
   */
  skin: number;
  columns: number;
  rows: number;
  /** The point at a place on one of the sheets. At the edges, both sheets have the same one. */
  at(side: 'front' | 'back', column: number, row: number): number;
}

export interface FilmPoint {
  /** The front is on top when a packet lies on its back. */
  side: 'front' | 'back' | 'both';
  column: number;
  row: number;
  x: number;
  y: number;
  /** How far it starts from the middle, so the two sheets are apart from the beginning. */
  bulge: number;
}

interface Link {
  a: number;
  b: number;
  length: number;
}

/** Points of the film are about this many to the width. More take much longer and look no better. */
const COLUMNS = 20;

export function createFilm({ width, length, holds, thickness }: FilmDesign, columns = COLUMNS): Film {
  const mesh = width / columns;
  // Four rows at a time between the seals, so simpler models can leave points out evenly.
  const rows = 4 * Math.round((length / mesh - 2 * SEAL_ROWS) / 4) + 2 * SEAL_ROWS;
  const gap = mesh * 0.9;
  const points: FilmPoint[] = [];
  const index = new Map<string, number>();
  const isJoined = (column: number, row: number): boolean =>
    column === 0 || column === columns || row <= SEAL_ROWS || row >= rows - SEAL_ROWS;

  for (const side of ['front', 'back'] as const) {
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++) {
        const joined = isJoined(column, row);
        if (joined && side === 'back') continue;
        const bulge = 0.012 * Math.sin((Math.PI * column) / columns) * Math.sin((Math.PI * row) / rows);
        index.set(`${side} ${column} ${row}`, points.length);
        points.push({
          side: joined ? 'both' : side,
          column,
          row,
          x: (column / columns - 0.5) * width,
          // The top of the print points away from the front of the shelf.
          y: (row / rows - 0.5) * length,
          bulge: joined ? 0 : side === 'front' ? bulge : -bulge,
        });
      }
    }
  }
  const at: Film['at'] = (side, column, row) => index.get(`${isJoined(column, row) ? 'front' : side} ${column} ${row}`)!;

  const links = (steps: readonly (readonly [number, number])[]): Link[] => {
    const seen = new Set<string>();
    return (['front', 'back'] as const).flatMap((side) =>
      points.flatMap(({ column, row }) =>
        steps.flatMap(([across, down]) => {
          const [toColumn, toRow] = [column + across, row + down];
          if (toColumn < 0 || toColumn > columns || toRow > rows) return [];
          const [a, b] = [at(side, column, row), at(side, toColumn, toRow)];
          if (seen.has(`${a} ${b}`)) return [];
          seen.add(`${a} ${b}`);
          return [{ a, b, length: Math.hypot((across * width) / columns, (down * length) / rows) }];
        }),
      ),
    );
  };

  const triangles: number[] = [];
  for (const side of ['front', 'back'] as const) {
    for (let row = SEAL_ROWS; row < rows - SEAL_ROWS; row++) {
      for (let column = 0; column < columns; column++) {
        const [a, b, c, d] = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => at(side, column + x!, row + y!));
        triangles.push(...(side === 'front' ? [a!, d!, c!, a!, c!, b!] : [a!, c!, d!, a!, b!, c!]));
      }
    }
  }

  return {
    points,
    threads: links([[1, 0], [0, 1], [1, 1], [-1, 1]]),
    folds: links([[2, 0], [0, 2]]),
    across: points.flatMap(({ side, column, row }, a) =>
      side === 'front' ? [{ a, b: at('back', column, row), length: thickness - gap }] : [],
    ),
    triangles: Uint32Array.from(triangles),
    volume: holds / 1000,
    gap,
    skin: gap * 0.4,
    columns,
    rows,
    at,
  };
}
