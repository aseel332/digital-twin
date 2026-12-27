import type { StoreNode } from './tree.ts';
import type { Box, Layout, Position, RackDesign, Side } from './types.ts';

/** One rack bay: 1.2 m of shelves between its own four posts. */
export interface RackBay {
  id: string;
  box: Box;
  facing: Side;
}

/** A place on a shelf that holds one product, such as L0-A1-002-03-C. */
export interface ShelfLocation {
  code: string;
  bay: string;
  /** The free space for products. */
  space: Box;
  /** The middle of its label, on the front edge of the shelf. */
  label: Position;
  facing: Side;
}

/** Thicknesses and widths, in metres, judged from photos of a real store. */
export const RACK_PARTS = {
  post: 0.04,
  postSteel: 0.002,
  panel: 0.001,
  /** Height of the folded edge that carries the labels. */
  shelfEdge: 0.04,
  shelfSteel: 0.001,
} as const;

/** The size of a printed shelf label. */
export const LABEL_SIZE = { width: 0.1, height: 0.1 / 3 } as const;
/** Space between a post and the label next to it. */
const LABEL_GAP = 0.045;

export function rackBays(nodes: StoreNode[]): RackBay[] {
  return nodes.flatMap(({ id, box, facing, type }) =>
    facing && type?.startsWith('rack-bay') ? [{ id, box, facing }] : [],
  );
}

/** The bay that a location code such as L0-A1-002-03-C is in, or nothing for other codes. */
export function bayOf(code: string): string | undefined {
  return /^\w+-(\w+-\d+)-\d+-\w+$/.exec(code)?.[1];
}

/** Every location in a bay, from the lowest shelf up and from left to right. */
export function shelfLocations({ id, box, facing }: RackBay, design: RackDesign): ShelfLocation[] {
  const { floor, shelfHeights, bins } = design;
  const { post, postSteel, shelfEdge } = RACK_PARTS;
  // Left and right are as seen by someone facing the shelf.
  const sign = facing === 'high' ? 1 : -1;
  const middle = box.x + box.width / 2;
  const binWidth = (box.width - 2 * post) / bins.length;
  const outermost = box.width / 2 - post - LABEL_GAP - LABEL_SIZE.width / 2;
  const front = facing === 'high' ? box.y + box.depth - postSteel : box.y + postSteel;

  return shelfHeights.flatMap((height, shelf) => {
    const above = shelfHeights[shelf + 1];
    const top = above === undefined ? box.height : above - shelfEdge;
    return bins.map((bin, index): ShelfLocation => {
      // From -1 for the leftmost bin to 1 for the rightmost.
      const across = bins.length === 1 ? 0 : (2 * index) / (bins.length - 1) - 1;
      const centre = middle + (sign * across * (box.width - 2 * post - binWidth)) / 2;
      return {
        code: `${floor}-${id}-${String(shelf + 1).padStart(2, '0')}-${bin}`,
        bay: id,
        facing,
        space: {
          x: centre - binWidth / 2,
          y: box.y + postSteel,
          up: box.up + height,
          width: binWidth,
          depth: box.depth - 2 * postSteel,
          height: top - height,
        },
        label: { x: middle + sign * across * outermost, y: front, up: box.up + height - shelfEdge / 2 },
      };
    });
  });
}

/** A beam across the top of an aisle, between two rows of racks. */
export interface TieBeam {
  id: string;
  x: number;
  from: number;
  to: number;
  up: number;
}

export function tieBeams(layout: Layout): TieBeam[] {
  const { width, depth, height } = layout.types['rack-bay']!.size;
  return layout.zones.flatMap(({ x, y, rackRows = [] }) =>
    rackRows.slice(1).flatMap((row, index) => {
      const previous = rackRows[index]!;
      return layout.racks.tiesAfterBay.map((bays) => ({
        id: `tie-${row.aisles[0]}-${bays}`,
        x: x + bays * width,
        from: y + previous.y + previous.aisles.length * depth,
        to: y + row.y,
        up: height - RACK_PARTS.post,
      }));
    }),
  );
}

/** Aisles that are all the same size, side by side, from the back of one row of racks to the next. */
export interface Aisles {
  /** The corner of the first aisle. */
  x: number;
  y: number;
  width: number;
  /** Distance from one aisle to the next. */
  pitch: number;
  count: number;
  /** Up to the lights. */
  height: number;
}

/** How far the space at the end of an aisle belongs to it. */
const AISLE_END = 1.5;

export function mainAisles({ zones, types, fittings }: Layout): Aisles {
  const zone = zones.find(({ rackRows }) => rackRows && rackRows.length > 1);
  if (!zone) throw new Error('The store has no aisles');
  const [first, second] = zone.rackRows!;
  const { depth } = types['rack-bay']!.size;
  return {
    x: zone.x - AISLE_END,
    // The back of the shelves on the near side of the aisle.
    y: zone.y + first!.y + (first!.aisles.length - 1) * depth,
    width: zone.width + 2 * AISLE_END,
    pitch: second!.y + depth - first!.y - (first!.aisles.length - 1) * depth,
    count: zone.rackRows!.length - 1,
    height: fittings.lightHeight,
  };
}

export interface RackSurface extends Box {
  finish: 'rack-panel' | 'shelf';
}

/**
 * The large surfaces of the racks, for working out how they shade the store.
 * Bays that stand side by side share one long shelf and back panel.
 */
export function rackSurfaces(bays: RackBay[], { shelfHeights }: RackDesign): RackSurface[] {
  const rows = Map.groupBy(bays, ({ box, facing }) => `${box.y} ${facing}`);
  return [...rows.values()].flatMap((row) => {
    const { box: first, facing } = row[0]!;
    const x = Math.min(...row.map(({ box }) => box.x));
    const width = Math.max(...row.map(({ box }) => box.x + box.width)) - x;
    // Slightly thicker than the real sheets, so light can't slip past an edge.
    const sheet = 0.004;
    const back = facing === 'high' ? first.y : first.y + first.depth - sheet;
    const ends = new Set(row.flatMap(({ box }) => [box.x, box.x + box.width]).map((end) => Number(end.toFixed(6))));
    return [
      { ...first, x, width, y: back, depth: sheet, finish: 'rack-panel' as const },
      ...[...ends].map((end) => ({ ...first, x: end - sheet / 2, width: sheet, finish: 'rack-panel' as const })),
      ...shelfHeights.map((height) => ({
        ...first,
        x,
        width,
        up: first.up + height - sheet,
        height: sheet,
        finish: 'shelf' as const,
      })),
    ];
  });
}
