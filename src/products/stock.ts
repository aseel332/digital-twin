import type { Equipment } from '../layout/equipment.ts';
import { frontOf } from '../layout/front.ts';
import type { ShelfLocation } from '../layout/racks.ts';
import { turnedBy } from '../layout/rotation.ts';
import type { Parcel } from '../parcels/types.ts';
import type { Box, Facing, Rotation, Size } from '../layout/types.ts';
import { seededRandom } from '../random.ts';
import { heapsOf, isBoxy, packetScale, packOf, pilesOf } from './catalogue.ts';
import { readPiece } from './heaps.ts';
import type { PiledPacket } from './piles.ts';
import type { Product } from './types.ts';

/** One physical item on a shelf. */
export interface Unit {
  /** Its shelf location or carton and a number, such as L0-A1-002-03-C/7. */
  id: string;
  product: Product;
  location: string;
  /** The middle of its base. For loose pieces, which can lie any way up, the middle of the whole piece. */
  x: number;
  y: number;
  up: number;
  /** How far it is turned, in radians. At zero its front faces higher y. */
  turn: number;
  /** Takes the place of `turn` for loose pieces, and for everything that was not put down neatly. */
  rotation?: Rotation;
  /** The units it stands or lies on. None if it is on the shelf itself. */
  on: string[];
  /** Only for packets, which all have their own shape. */
  packet?: {
    model: PiledPacket;
    /** How much bigger it is than its model: across, from front to back, and up. */
    scale: Size;
  };
  /** Only for loose pieces, which come in many sizes: how much bigger it is than usual. */
  piece?: { scale: number };
  /** Only for sacks and packs that are parcels themselves. */
  parcel?: Parcel;
}

/** Anything in the store that can be picked up. */
export type Item = Unit | Equipment;

export function isUnit(item: Item): item is Unit {
  return 'product' in item;
}

/** The least space around products, in metres. */
const GAP = { side: 0.004, between: 0.004, front: 0.01, back: 0.004, above: 0.02 } as const;
/** Soft packets can lie closer to the side of a tray, because they give way. */
const SOFT_GAP = 0.002;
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
/** How full a location is, as a share of what fits. Orders empty the shelves all day, so few are full. */
const LEAST_FULL = 0.12;
/** Loose things look sold out long before they are, so their heaps are kept fuller. */
const LEAST_HEAP = 0.45;
/** The share of locations that have sold out. */
const SOLD_OUT = 0.08;

/**
 * Fills the shelves. The same seed always gives exactly the same shelves.
 * `counts` sets how many units lie at some locations, for scenes that need a
 * certain number.
 */
export function stockShelves(
  products: Product[],
  locations: ShelfLocation[],
  seed: number,
  counts: Partial<Record<string, number>> = {},
): Unit[] {
  const productAt = new Map(products.flatMap((product) => product.locations.map((code) => [code, product] as const)));
  return locations.flatMap((location) => {
    const { code } = location;
    const product = productAt.get(code);
    const count = counts[code];
    if (!product || (count === undefined && isSoldOut(product, code, seed))) return [];
    return stockWay(product)(product, location, seed, count);
  });
}

function stockWay(product: Product): typeof stockStacks {
  const { shape } = packOf(product);
  return shape === 'packet' ? stockPile : shape === 'produce' ? stockHeap : stockStacks;
}

/** Every product is always left at its first location, so that each one can be found. */
function isSoldOut(product: Product, code: string, seed: number): boolean {
  return code !== product.locations[0] && seededRandom(`${seed} ${code} sold out`)() < SOLD_OUT;
}

/** How many are left out of the most that fit. Nearly empty is more likely than nearly full. */
function unitsLeft(most: number, random: () => number, least: number = LEAST_FULL): number {
  return Math.max(1, Math.round(most * (least + (1 - least) * random() ** 1.3)));
}

/** The products in open cartons, packed in tight rows from the bottom up. */
export function fillCartons(products: Product[], equipment: Equipment[]): Unit[] {
  return equipment.flatMap(({ id, holds, inside }) => {
    if (!holds || !inside) return [];
    const product = products.find((each) => each.id === holds.product);
    if (!product) throw new Error(`"${id}" holds an unknown product "${holds.product}"`);
    if (!fitsInRows(product, holds.count, inside)) throw new Error(`${holds.count} of "${product.id}" do not fit in "${id}"`);
    const { cell, across, deep } = shelfGrid(product, { space: inside });
    const [stepX, stepY] = [cell.width + GAP.between, cell.depth + GAP.between];
    const start = {
      x: inside.x + (inside.width - (across - 1) * stepX) / 2,
      y: inside.y + (inside.depth - (deep - 1) * stepY) / 2,
    };
    return Array.from({ length: holds.count }, (_, index): Unit => {
      const layer = Math.floor(index / (across * deep));
      const place = index % (across * deep);
      return {
        id: `${id}/${index + 1}`,
        product,
        location: id,
        x: start.x + (place % across) * stepX,
        y: start.y + Math.floor(place / across) * stepY,
        up: inside.up + layer * product.size.height,
        turn: 0,
        on: layer > 0 ? [`${id}/${index + 1 - across * deep}`] : [],
      };
    });
  });
}

/** Whether products can be shown in an open carton. Soft ones don't lie in rows. */
export function fitsInRows(product: Product, count: number, space: Box): boolean {
  const { across, deep, layers } = shelfGrid(product, { space });
  return !['packet', 'produce'].includes(packOf(product).shape) && count <= across * deep * layers;
}

/** How many fit side by side, behind each other and on top of each other. */
export function shelfGrid(product: Product, { space, facing = 'high' }: { space: Box; facing?: Facing }) {
  const { size, weight } = product;
  const shelf = frontOf(space, facing);
  const { carries } = packOf(product);
  // Every unit keeps to its own cell, which has room for it to stand crooked.
  const angle = isBoxy(product) ? CROOKED.box + CROOKED.stacked : 0;
  const cell = {
    width: size.width * Math.cos(angle) + size.depth * Math.sin(angle) + 2 * SHIFT,
    depth: size.depth * Math.cos(angle) + size.width * Math.sin(angle) + 2 * SHIFT,
  };
  const fit = (length: number, each: number): number => Math.floor((length + GAP.between) / (each + GAP.between));
  const across = fit(shelf.width - 2 * GAP.side, cell.width);
  const deep = fit(shelf.depth - GAP.front - GAP.back, cell.depth);
  const strongEnough = 1 + Math.floor(carries / weight);
  const layers = Math.min(Math.floor((space.height - GAP.above) / size.height), strongEnough, MOST_LAYERS);
  return { cell, across, deep, layers };
}

/** Rows of things that keep their shape, side by side and on top of each other. */
function stockStacks(product: Product, location: ShelfLocation, seed: number, wanted?: number): Unit[] {
  const { code, space, facing } = location;
  const shelf = frontOf(space, facing);
  const { cell, across, deep, layers } = shelfGrid(product, location);
  if (across < 1 || deep < 1 || layers < 1) throw new Error(`"${product.id}" does not fit in ${code}`);

  // Each location has its own random numbers, so changing one leaves the others alone.
  const random = seededRandom(`${seed} ${code}`);
  const between = (low: number, high: number): number => low + (high - low) * random();

  const freeWidth = shelf.width - 2 * GAP.side - across * cell.width - (across - 1) * GAP.between;
  const gap = GAP.between + (across > 1 ? between(0, Math.min(freeWidth / (across - 1), LOOSE_GAP - GAP.between)) : 0);
  const left = GAP.side + between(0, freeWidth - (across - 1) * (gap - GAP.between));

  if (wanted !== undefined && wanted > across * deep * layers) throw new Error(`${wanted} of "${product.id}" do not fit in ${code}`);
  const heights = columnHeights(across, deep, layers, random, wanted);
  const rows = heights.length / across;
  const freeDepth = shelf.depth - GAP.front - GAP.back - rows * cell.depth - (rows - 1) * GAP.between;
  const front = GAP.front + between(0, Math.min(freeDepth, DEEPEST_FRONT - GAP.front));

  const round = !isBoxy(product);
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
        ...shelf.at(across, inwards),
        up: space.up + layer * product.size.height,
        turn: shelf.turn + turn,
        on: layer > 0 ? [below!.id] : [],
      });
    }
  });
  return units;
}

/** A pile of soft packets, chosen from the simulated ones. The last few may have been sold already. */
function stockPile(product: Product, location: ShelfLocation, seed: number, wanted?: number): Unit[] {
  const { code, space, facing } = location;
  const shelf = frontOf(space, facing);
  const { piles } = pilesOf(product);
  const { pile, backwards } = choosePile(code, seed, piles.length);
  const random = seededRandom(`${seed} ${code}`);

  const all = piles[pile]!;
  if (wanted !== undefined && wanted > all.length) throw new Error(`${wanted} of "${product.id}" do not fit in ${code}`);
  const packets = all.slice(0, wanted ?? unitsLeft(all.length, random));
  // The pile lies with its length along the depth of the shelf.
  const scale = packetScale(product);
  const around = backwards ? -1 : 1;
  const edges = (axis: 'x' | 'y', by: number) => {
    const ends = packets.flatMap(({ base, low, high }) => [base[axis] + low[axis], base[axis] + high[axis]]).map((end) => end * by * around);
    return { low: Math.min(...ends), high: Math.max(...ends) };
  };
  const [sides, ends] = [edges('x', scale.width), edges('y', scale.depth)];
  const freeWidth = shelf.width - 2 * SOFT_GAP - (sides.high - sides.low);
  const freeDepth = shelf.depth - GAP.front - GAP.back - (ends.high - ends.low);
  const top = Math.max(...packets.map(({ base, high }) => base.up + high.up)) * scale.height;
  if (freeWidth < 0 || freeDepth < 0 || top > space.height - GAP.above) throw new Error(`"${product.id}" does not fit in ${code}`);

  // Measured from the front left corner, as seen by someone facing the shelf.
  const left = SOFT_GAP + freeWidth * random() - sides.low;
  const front = GAP.front + Math.min(freeDepth, DEEPEST_FRONT - GAP.front) * random() + ends.high;
  return packets.map((model, index) => {
    const across = left + model.base.x * scale.width * around;
    const inwards = front - model.base.y * scale.depth * around;
    return {
      id: `${code}/${index + 1}`,
      product,
      location: code,
      ...shelf.at(across, inwards),
      up: space.up + model.base.up * scale.height,
      turn: (shelf.turn + (backwards ? Math.PI : 0)) % (2 * Math.PI),
      on: model.on.map((below) => `${code}/${below + 1}`),
      packet: { model, scale },
    };
  });
}

/** A heap of loose fruit or vegetables, chosen from the simulated ones. The last few may have been sold already. */
function stockHeap(product: Product, { code, space, facing }: ShelfLocation, seed: number, wanted?: number): Unit[] {
  const { heaps, kept } = heapsOf(product);
  const { pile, backwards } = choosePile(code, seed, heaps.length);
  const all = heaps[pile]!;
  if (wanted !== undefined && wanted > all.length) throw new Error(`${wanted} of "${product.id}" do not fit in ${code}`);

  const shelf = frontOf(space, facing);
  // Bins are low at the front, so what lies in them can't be turned around.
  const around = backwards && kept === 'shelf' ? -1 : 1;
  const turn = (shelf.turn + (around < 0 ? Math.PI : 0)) % (2 * Math.PI);
  const count = wanted ?? unitsLeft(all.length, seededRandom(`${seed} ${code}`), LEAST_HEAP);
  return all.slice(0, count).map((numbers, index) => {
    const { place, rotation, scale, on } = readPiece(numbers);
    return {
      id: `${code}/${index + 1}`,
      product,
      location: code,
      ...shelf.at(shelf.width / 2 + place.x * around, shelf.depth / 2 - place.y * around),
      up: space.up + place.up,
      turn,
      rotation: turnedBy(rotation, turn),
      on: on.map((below) => `${code}/${below + 1}`),
      piece: { scale },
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
  const turn = (Math.floor(seededRandom(`${seed} pile`)() * 1000) + along + Number(shelf) * piles) % (2 * piles);
  return { pile: turn % piles, backwards: turn >= piles };
}

/**
 * How many units stand in each column, row by row from the front. The front is
 * filled first, and then a few units are taken away again, as pickers do.
 */
function columnHeights(across: number, deep: number, layers: number, random: () => number, wanted?: number): number[] {
  const count = wanted ?? unitsLeft(Math.min(across * deep * layers, MOST_UNITS), random);
  const heights = Array.from({ length: Math.ceil(count / layers) }, (_, column) =>
    Math.min(layers, count - column * layers),
  );
  while (heights.length % across !== 0) heights.push(0);

  const taken = wanted === undefined ? Math.floor((random() * count) / 3) : 0;
  for (let i = 0; i < taken; i++) {
    const column = Math.floor(random() * across);
    if (heights[column]! > 0) heights[column]!--;
  }
  return heights;
}
