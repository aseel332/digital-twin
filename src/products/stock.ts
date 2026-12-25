import type { ShelfLocation } from '../layout/racks.ts';
import { seededRandom } from '../random.ts';
import { packOf } from './catalogue.ts';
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
  /** The unit it stands on, if it isn't on the shelf itself. */
  on?: string;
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
    return product ? stockLocation(product, location, seed) : [];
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

function stockLocation(product: Product, location: ShelfLocation, seed: number): Unit[] {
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
        ...(layer > 0 && { on: below!.id }),
      });
    }
  });
  return units;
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
