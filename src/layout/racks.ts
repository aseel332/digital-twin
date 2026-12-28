import { frontOf, isSideways } from './front.ts';
import type { StoreNode } from './tree.ts';
import type { Box, Facing, Layout, Position, RackDesign, RackType } from './types.ts';

/** One rack bay: 1.2 m of shelves between its own four posts. */
export interface RackBay {
  id: string;
  box: Box;
  facing: Facing;
  rack: RackType;
}

/** A place on a shelf that holds one product, such as L0-A1-002-03-C. */
export interface ShelfLocation {
  code: string;
  bay: string;
  /** The free space for products. */
  space: Box;
  /** The middle of its label, on the front edge of the shelf. */
  label: Position;
  facing: Facing;
}

/** Thicknesses and widths, in metres, judged from photos of a real store. */
export const RACK_PARTS = {
  post: 0.04,
  postSteel: 0.002,
  panel: 0.001,
  /** Height of the folded edge that carries the labels. */
  shelfEdge: 0.04,
  shelfSteel: 0.001,
  /** From one hole in a post to the next. Shelves can only be bolted on at a hole. */
  holeSpacing: 0.34 / 12,
} as const;

/** The size of a printed shelf label. */
export const LABEL_SIZE = { width: 0.1, height: 0.1 / 3 } as const;
/** Space between a post and the label next to it. */
const LABEL_GAP = 0.045;
/** Space to the left of a label that has a name to its right. */
const NAMED_GAP = 0.02;

export function rackBays(nodes: StoreNode[]): RackBay[] {
  return nodes.flatMap(({ id, box, facing, rack }) => (facing && rack ? [{ id, box, facing, rack }] : []));
}

/** The bay that a location code such as L0-A1-002-03-C is in, or nothing for other codes. */
export function bayOf(code: string): string | undefined {
  return /^\w+-(\w+-\d+)-\d+-\w+$/.exec(code)?.[1];
}

/** Every location in a bay, from the lowest shelf up and from left to right. */
export function shelfLocations({ id, box, facing, rack: { shelfHeights } }: RackBay, { floor, bins, names }: RackDesign): ShelfLocation[] {
  const { post, postSteel, shelfEdge } = RACK_PARTS;
  const front = frontOf(box, facing);
  const binWidth = (front.width - 2 * post) / bins.length;
  const outermost = front.width / 2 - post - LABEL_GAP - LABEL_SIZE.width / 2;
  // Names are written to the right of the labels, so there the labels are at the left of each bin.
  const named = names.includes(id.split('-')[0]!);

  return shelfHeights.flatMap((height, shelf) => {
    const above = shelfHeights[shelf + 1];
    const top = above === undefined ? box.height : above - shelfEdge;
    return bins.map((bin, index): ShelfLocation => {
      // From -1 for the leftmost bin to 1 for the rightmost.
      const across = bins.length === 1 ? 0 : (2 * index) / (bins.length - 1) - 1;
      return {
        code: `${floor}-${id}-${String(shelf + 1).padStart(2, '0')}-${bin}`,
        bay: id,
        facing,
        space: {
          ...front.area(post + index * binWidth, postSteel, binWidth, front.depth - 2 * postSteel),
          ...{ up: box.up + height, height: top - height },
        },
        label: {
          ...front.at(
            named ? post + index * binWidth + NAMED_GAP + LABEL_SIZE.width / 2 : front.width / 2 + across * outermost,
            postSteel,
          ),
          up: box.up + height - shelfEdge / 2,
        },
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
export function rackSurfaces(bays: RackBay[]): RackSurface[] {
  const rows = Map.groupBy(bays, ({ box, facing, rack }) =>
    [facing, isSideways(facing) ? box.x : box.y, box.height, rack.open, ...rack.shelfHeights].join(' '),
  );
  return [...rows.values()].flatMap(sideBySide).flatMap((row) => {
    const { box: first, facing, rack } = row[0]!;
    const [start, size] = along(facing);
    const from = Math.min(...row.map(({ box }) => box[start]));
    const length = Math.max(...row.map(({ box }) => box[start] + box[size])) - from;
    const whole = { ...first, [start]: from, [size]: length };
    // Slightly thicker than the real sheets, so light can't slip past an edge.
    const sheet = 0.004;
    const shelves = rack.shelfHeights.map((height) => ({
      ...whole,
      ...{ up: first.up + height - sheet, height: sheet, finish: 'shelf' as const },
    }));
    if (rack.open) return shelves;
    const front = frontOf(whole, facing);
    const ends = new Set(row.flatMap(({ box }) => [box[start], box[start] + box[size]]).map((end) => Number(end.toFixed(6))));
    return [
      { ...whole, ...front.area(0, front.depth - sheet, front.width, sheet), finish: 'rack-panel' as const },
      ...[...ends].map((end) => ({ ...first, [start]: end - sheet / 2, [size]: sheet, finish: 'rack-panel' as const })),
      ...shelves,
    ];
  });
}

/** Splits a row of bays wherever there is something between them, such as the wall of a cold room. */
function sideBySide(row: RackBay[]): RackBay[][] {
  const [start, size] = along(row[0]!.facing);
  const parts: RackBay[][] = [];
  for (const bay of row.toSorted((a, b) => a.box[start] - b.box[start])) {
    const last = parts.at(-1)?.at(-1)?.box;
    if (last && bay.box[start] - last[start] - last[size] < 0.01) parts.at(-1)!.push(bay);
    else parts.push([bay]);
  }
  return parts;
}

/** The axis that a row of bays runs along. */
function along(facing: Facing): ['x', 'width'] | ['y', 'depth'] {
  return isSideways(facing) ? ['y', 'depth'] : ['x', 'width'];
}
