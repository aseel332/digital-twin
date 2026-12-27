import type { Position, Size } from '../../src/layout/types.ts';
import type { PacketPiles, PiledPacket } from '../../src/products/piles.ts';
import type { FilmDesign } from '../../src/products/types.ts';
import { seededRandom } from '../../src/random.ts';
import { createFilm, type Film } from './film.ts';
import { settle, type Drop, type Space } from './simulation.ts';
import { outerSurface, type Surface } from './surface.ts';

/** How people stack one kind of packet: neat layers, more or less. */
export interface Arrangement {
  count: number;
  /** Where the packets of each layer go. After the last layer, the first one is repeated. */
  layers: Place[][];
  /** How far they typically stray from that, in metres and radians. */
  loose: Place;
}

/** The middle of a packet, measured from the middle of the pile. */
export interface Place {
  x: number;
  y: number;
  turn: number;
}

/** Straight rows, `apart` from middle to middle. */
export function rows(across: number, deep: number, apart: { x: number; y: number }): Place[] {
  return Array.from({ length: across * deep }, (_, i) => ({
    x: ((i % across) - (across - 1) / 2) * apart.x,
    y: (Math.floor(i / across) - (deep - 1) / 2) * apart.y,
    turn: 0,
  }));
}

export interface SettledPile {
  /** The size of each packet, as well as it can be measured when it lies crooked. */
  sizes: Size[];
  grid: PacketPiles['grid'];
  packets: PiledPacket[];
  surfaces: Surface[];
}

const SECONDS = 2.5;

/** Stacks packets in the air, drops them, and describes how they come to rest. */
export function makePile(name: string, design: FilmDesign, plan: Arrangement, space: Space, seed: number): SettledPile {
  const film = createFilm(design);
  const settled = settle(film, dropsFor(plan, design, seed), space, SECONDS, seed);

  const middles = settled.map((points) => middleOf(points));
  const order = settled.map((_, i) => i).sort((a, b) => middles[a]!.up - middles[b]!.up);
  const sorted = order.map((i) => settled[i]!);
  const surfaces = sorted.map((points) => outerSurface(film, points));
  const packets = surfaces.map((surface, i): PiledPacket => {
    const base = { ...middleOf(sorted[i]!), up: Math.min(...surface.positions.map((point) => point.y)) };
    for (const point of surface.positions) point.sub({ x: base.x, y: base.up, z: base.y });
    return {
      model: `${name}-${i + 1}`,
      base: rounded(base),
      ...extent(surface),
      ...holds(film, surface),
      on: sorted.slice(0, i).flatMap((below, j) => (liesOn(film.gap, sorted[i]!, below) ? [j] : [])),
    };
  });
  const sizes = surfaces.map((surface) => sizeOf(film, surface));
  return {
    sizes,
    grid: { columns: film.columns, rows: film.rows },
    packets,
    surfaces,
  };
}

function dropsFor({ count, layers, loose }: Arrangement, { thickness }: FilmDesign, seed: number): Drop[] {
  const random = seededRandom(`drops ${seed}`);
  // Mostly small, sometimes large, and never more than twice the typical amount.
  const stray = (typical: number): number => (random() + random() + random() - 1.5) * (4 / 3) * typical;
  const places: (Place & { layer: number; neighbour: number })[] = [];
  for (let layer = 0; places.length < count; layer++) {
    places.push(...layers[layer % layers.length]!.map((place, neighbour) => ({ ...place, layer, neighbour })));
  }
  return places.slice(0, count).map(({ x, y, turn, layer, neighbour }) => ({
    x: x + stray(loose.x),
    y: y + stray(loose.y),
    // Neighbours start at different heights, or their edges would be tangled from the beginning.
    up: thickness * (0.9 + layer * 1.35 + (UNEVEN[neighbour % UNEVEN.length]! * 0.6) + random() * 0.2),
    turn: turn + stray(loose.turn),
  }));
}

/** Which of four neighbours, in two rows of two, start a little higher. */
const UNEVEN = [0, 1, 1, 0] as const;

function middleOf(points: Float64Array): Position {
  const sum = [0, 0, 0];
  points.forEach((value, i) => (sum[i % 3]! += value));
  const [x, up, y] = sum.map((total) => total / (points.length / 3));
  return { x: x!, y: y!, up: up! };
}

/** Whether enough of the first packet rests on top of the second. */
function liesOn(gap: number, above: Float64Array, below: Float64Array): boolean {
  let touching = 0;
  for (let i = 0; i < above.length; i += 3) {
    for (let j = 0; j < below.length; j += 3) {
      const up = above[i + 1]! - below[j + 1]!;
      const distance = Math.hypot(above[i]! - below[j]!, up, above[i + 2]! - below[j + 2]!);
      if (distance < gap * 1.15 && up > distance * 0.6) touching++;
    }
  }
  return touching >= 6;
}

/** The corners of the box around a packet. */
function extent({ positions }: Surface): Pick<PiledPacket, 'low' | 'high'> {
  const corner = (choose: (...values: number[]) => number): Position => {
    const [x, up, y] = (['x', 'y', 'z'] as const).map((axis) => choose(...positions.map((point) => point[axis])));
    return rounded({ x: x!, y: y!, up: up! });
  };
  return { low: corner(Math.min), high: corner(Math.max) };
}

/** Where a gripper could hold it. */
function holds({ columns, rows }: Film, { positions }: Surface): Pick<PiledPacket, 'front' | 'seal'> {
  const front = (column: number, row: number): Position => {
    const { x, y, z } = positions[row * (columns + 1) + column]!;
    return rounded({ x, y: z, up: y });
  };
  return { front: front(columns / 2, rows / 2), seal: front(columns / 2, 0) };
}

/** Measured straight across the middle, as if with a calliper. */
function sizeOf({ columns, rows }: Film, { positions }: Surface): Size {
  const at = (column: number, row: number, sheet = 0) =>
    positions[(sheet * (rows + 1) + row) * (columns + 1) + column]!;
  return {
    width: at(0, rows / 2).distanceTo(at(columns, rows / 2)),
    depth: at(columns / 2, rows / 2).distanceTo(at(columns / 2, rows / 2, 1)),
    height: at(columns / 2, 0).distanceTo(at(columns / 2, rows)),
  };
}

function rounded({ x, y, up }: Position): Position {
  return { x: round(x), y: round(y), up: round(up) };
}

/** To a tenth of a millimetre. */
function round(metres: number): number {
  return Number(metres.toFixed(4));
}
