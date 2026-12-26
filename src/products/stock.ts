import type { ShelfLocation } from '../layout/racks.ts';
import type { Size } from '../layout/types.ts';
import { seededRandom } from '../random.ts';
import { packOf, pilesOf } from './catalogue.ts';
import type { PiledPacket } from './piles.ts';
import type { Product } from './types.ts';

/** One physical item on a shelf. */
export interface Unit {
  /** Its shelf location and a number, such as L0-A1-002-03-C/7. */
  id: string;
  product: Product;
  location: string;
  /** The middle of its base. */
  x: number;
  y: number;
  up: number;
  /** How far it is turned, in radians. At zero its front faces higher y. */
  turn: number;
  /** The units it stands or lies on. None if it is on the shelf itself. */
  on: string[];
  /** Only for packets, which all have their own shape. */
  packet?: {
    model: PiledPacket;
    /** How much bigger it is than its model: across, from front to back, and up. */
    scale: Size;
  };
}

/** The least space around products, in metres. */
const GAP = { side: 0.004, between: 0.004, front: 0.01, back: 0.004, above: 0.02 } as const;
/** The most that people leave between two neighbours. */
const LOOSE_GAP = 0.02;
/** The furthest from the shelf edge that the front row starts. */
const DEEPEST_FRONT = 0.06;
/** How crooked things stand, in radians. Round things can face almost any way. */
const CROOKED = { box: 0.035, stacked: 0.009, round: 0.6 } as const;
/** How far a unit is off-centre on the one below. */
const SHIFT = 0.0015;
/** A location is refilled long before it holds a hundred bars of soap. */
const MOST_UNITS = 24;
const MOST_LAYERS = 4;

/** Fills the shelves. The same seed always gives exactly the same shelves. */
export function stockShelves(products: Product[], locations: ShelfLocation[], seed: number): Unit[] {
  const productAt = new Map(products.flatMap((product) => product.locations.map((code) => [code, product] as const)));
  return locations.flatMap((location) => {
    const product = productAt.get(location.code);
    if (!product) return [];
    return packOf(product).shape === 'packet' ? stockPile(product, location, seed) : stockStacks(product, location, seed);
  });
}

/** How many fit side by side, behind each other and on top of each other. */
export function shelfGrid(product: Product, { space }: Pick<ShelfLocation, 'space'>) {
  const { size, weight } = product;
  const { shape, carries } = packOf(product);
  // Every unit keeps to its own cell, which has room for it to stand crooked.
  const angle = shape === 'box' ? CROOKED.box + CROOKED.stacked : 0;
  const cell = {
    width: size.width * Math.cos(angle) + size.depth * Math.sin(angle) + 2 * SHIFT,
    depth: size.depth * Math.cos(angle) + size.width * Math.sin(angle) + 2 * SHIFT,
  };
  const fit = (length: number, each: number): number => Math.floor((length + GAP.between) / (each + GAP.between));
  const across = fit(space.width - 2 * GAP.side, cell.width);
  const deep = fit(space.depth - GAP.front - GAP.back, cell.depth);
  const strongEnough = 1 + Math.floor(carries / weight);
  const layers = Math.min(Math.floor((space.height - GAP.above) / size.height), strongEnough, MOST_LAYERS);
  return { cell, across, deep, layers };
}

/** Rows of things that keep their shape, side by side and on top of each other. */
function stockStacks(product: Product, location: ShelfLocation, seed: number): Unit[] {
  const { code, space, facing } = location;
  const { cell, across, deep, layers } = shelfGrid(product, location);
  if (across < 1 || deep < 1 || layers < 1) throw new Error(`"${product.id}" does not fit in ${code}`);

  // Each location has its own random numbers, so changing one leaves the others alone.
  const random = seededRandom(`${seed} ${code}`);
  const between = (low: number, high: number): number => low + (high - low) * random();

  const freeWidth = space.width - 2 * GAP.side - across * cell.width - (across - 1) * GAP.between;
  const gap = GAP.between + (across > 1 ? between(0, Math.min(freeWidth / (across - 1), LOOSE_GAP - GAP.between)) : 0);
  const left = GAP.side + between(0, freeWidth - (across - 1) * (gap - GAP.between));

  const heights = columnHeights(across, deep, layers, random);
  const rows = heights.length / across;
  const freeDepth = space.depth - GAP.front - GAP.back - rows * cell.depth - (rows - 1) * GAP.between;
  const front = GAP.front + between(0, Math.min(freeDepth, DEEPEST_FRONT - GAP.front));

  const round = packOf(product).shape !== 'box';
  const units: Unit[] = [];
  heights.forEach((height, column) => {
    // Measured from the front left corner, as seen by someone facing the shelf.
    const fromLeft = left + (column % across) * (cell.width + gap) + cell.width / 2;
    const fromFront = front + Math.floor(column / across) * (cell.depth + GAP.between) + cell.depth / 2;
    const turned = round ? between(-CROOKED.round, CROOKED.round) : between(-CROOKED.box, CROOKED.box);

    for (let layer = 0; layer < height; layer++) {
      const across = fromLeft + between(-SHIFT, SHIFT);
      const inwards = fromFront + between(-SHIFT, SHIFT);
      const extra = round ? CROOKED.round : CROOKED.stacked;
      const turn = turned + (layer > 0 ? between(-extra, extra) : 0);
      const below = units.at(-1);
      units.push({
        id: `${code}/${units.length + 1}`,
        product,
        location: code,
        x: facing === 'high' ? space.x + across : space.x + space.width - across,
        y: facing === 'high' ? space.y + space.depth - inwards : space.y + inwards,
        up: space.up + layer * product.size.height,
        turn: facing === 'high' ? turn : turn + Math.PI,
        on: layer > 0 ? [below!.id] : [],
      });
    }
  });
  return units;
}

/** A pile of soft packets, chosen from the simulated ones. The last few may have been sold already. */
function stockPile(product: Product, location: ShelfLocation, seed: number): Unit[] {
  const { code, space, facing } = location;
  const { size, piles } = pilesOf(product);
  const { pile, backwards } = choosePile(code, seed, piles.length);
  const random = seededRandom(`${seed} ${code}`);

  const all = piles[pile]!;
  const packets = all.slice(0, Math.max(1, Math.round(all.length * (0.35 + 0.65 * random()))));
  // The pile lies with its length along the depth of the shelf.
  const scale = {
    width: product.size.width / size.width,
    depth: product.size.height / size.height,
    height: product.size.depth / size.depth,
  };
  const around = backwards ? -1 : 1;
  const edges = (axis: 'x' | 'y', by: number) => {
    const ends = packets.flatMap(({ base, low, high }) => [base[axis] + low[axis], base[axis] + high[axis]]).map((end) => end * by * around);
    return { low: Math.min(...ends), high: Math.max(...ends) };
  };
  const [sides, ends] = [edges('x', scale.width), edges('y', scale.depth)];
  const freeWidth = space.width - 2 * GAP.side - (sides.high - sides.low);
  const freeDepth = space.depth - GAP.front - GAP.back - (ends.high - ends.low);
  const top = Math.max(...packets.map(({ base, high }) => base.up + high.up)) * scale.height;
  if (freeWidth < 0 || freeDepth < 0 || top > space.height - GAP.above) throw new Error(`"${product.id}" does not fit in ${code}`);

  // Measured from the front left corner, as seen by someone facing the shelf.
  const left = GAP.side + freeWidth * random() - sides.low;
  const front = GAP.front + Math.min(freeDepth, DEEPEST_FRONT - GAP.front) * random() + ends.high;
  return packets.map((model, index) => {
    const across = left + model.base.x * scale.width * around;
    const inwards = front - model.base.y * scale.depth * around;
    return {
      id: `${code}/${index + 1}`,
      product,
      location: code,
      x: facing === 'high' ? space.x + across : space.x + space.width - across,
      y: facing === 'high' ? space.y + space.depth - inwards : space.y + inwards,
      up: space.up + model.base.up * scale.height,
      turn: (facing === 'high') === backwards ? Math.PI : 0,
      on: model.on.map((below) => `${code}/${below + 1}`),
      packet: { model, scale },
    };
  });
}

/**
 * Every pile can also be turned around. They take turns along each shelf and
 * from shelf to shelf, so the same pile never lies next to itself.
 */
export function choosePile(code: string, seed: number, piles: number): { pile: number; backwards: boolean } {
  const [, bay, shelf, bin] = /-(\d+)-(\d+)-(\w)$/.exec(code) ?? [];
  if (!bay || !shelf || !bin) throw new Error(`"${code}" is not a shelf location`);
  const along = Number(bay) * 3 + bin.charCodeAt(0);
  const turn = (Math.floor(seededRandom(seed)() * 1000) + along + Number(shelf) * piles) % (2 * piles);
  return { pile: turn % piles, backwards: turn >= piles };
}

/**
 * How many units stand in each column, row by row from the front. The front is
 * filled first, and then a few units are taken away again, as pickers do.
 */
function columnHeights(across: number, deep: number, layers: number, random: () => number): number[] {
  const most = Math.min(across * deep * layers, MOST_UNITS);
  const count = Math.max(1, Math.round(most * (0.35 + 0.65 * random())));
  const heights = Array.from({ length: Math.ceil(count / layers) }, (_, column) =>
    Math.min(layers, count - column * layers),
  );
  while (heights.length % across !== 0) heights.push(0);

  const taken = Math.floor((random() * count) / 3);
  for (let i = 0; i < taken; i++) {
    const column = Math.floor(random() * across);
    if (heights[column]! > 0) heights[column]!--;
  }
  return heights;
}
