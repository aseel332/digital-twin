import type { ShelfLocation } from '../src/layout/racks.ts';
import type { Product } from '../src/products/types.ts';

/** A free place on the shelves, with what matters for choosing who gets it. */
export interface Place extends Pick<ShelfLocation, 'code' | 'bay' | 'space'> {
  aisle: string;
  /** The top of its shelf above the floor. */
  height: number;
  /** Whether its bay is for best sellers. */
  fast: boolean;
}

/** Products over this weight, in kilograms, go no higher than this, in metres. */
export const HEAVY = { weight: 0.7, highest: 1.2 } as const;
/** The easiest height to reach, in metres. */
const EASY_HEIGHT = 1;
/** Walking a metre further costs as much as reaching this many metres higher or lower. */
const WALKING = 0.1;
/** The most places side by side for one product, which is also the length of a shelf. */
const LONGEST_RUN = 3;

/**
 * Gives places to products that have none, the way a store manager would:
 *
 * - Each category gets its own bays, and stays within one aisle.
 * - Best sellers get more places, at an easy height and close to the packing
 *   tables. The very best ones get a second place in the bays for fast-moving
 *   items.
 * - Heavy products stay low.
 *
 * With too little room for that, each product gets the best single places that
 * are left. Returns the location codes for each product ID, or fails if some
 * product gets none. Packing is at high x.
 */
export function shelve(products: Product[], places: Place[]): Map<string, string[]> {
  const missing = (chosen: Map<string, string[]>): string[] => [...chosen].filter(([, codes]) => codes.length === 0).map(([id]) => id);
  const planned = shelveByCategory(products, places);
  if (missing(planned).length === 0) return planned;
  const dealt = dealOut(products, places);
  if (missing(dealt).length > 0) throw new Error(`There is no free place for: ${missing(dealt).join(', ')}`);
  return dealt;
}

/** Products get nothing where their category has too few places. */
function shelveByCategory(products: Product[], places: Place[]): Map<string, string[]> {
  const chosen = new Map<string, string[]>(products.map(({ id }) => [id, []]));
  const aisles = [...Map.groupBy(places, ({ aisle }) => aisle).values()];
  const categories = [...Map.groupBy(products, ({ category }) => category).values()];

  splitByAisle(categories, aisles).forEach((own, index) => {
    const aisle = aisles[index]!;
    const normal = [...Map.groupBy(aisle.filter(({ fast }) => !fast), ({ bay }) => bay).values()];
    const bays = shareOut(own.map((category) => category.length), normal.length);
    let next = 0;
    own.forEach((category, number) => {
      const from = next;
      next += bays[number]!;
      const free = new FreePlaces(normal.slice(from, next).flat());
      const runs = roomFor(category, free).flatMap(([product, count]) => runsOf(count).map((length) => [product, length] as const));
      for (const [product, length] of runs) chosen.get(product.id)!.push(...free.take(product, length));
    });

    const fast = new FreePlaces(aisle.filter((place) => place.fast));
    for (const product of bestFirst(own.flat())) {
      if (fast.fits(product, LONGEST_RUN)) chosen.get(product.id)!.push(...fast.take(product, LONGEST_RUN));
    }
  });
  return chosen;
}

/** Products take turns to choose one place, until none fit any more. Heavy ones go first, because fewer places suit them. */
function dealOut(products: Product[], places: Place[]): Map<string, string[]> {
  const chosen = new Map<string, string[]>(products.map(({ id }) => [id, []]));
  const free = new FreePlaces(places);
  let waiting = [...bestFirst(products.filter(isHeavy)), ...bestFirst(products.filter((each) => !isHeavy(each)))];
  while (waiting.length > 0) {
    waiting = waiting.filter((product) => {
      if (!free.fits(product, 1)) return false;
      chosen.get(product.id)!.push(...free.take(product, 1));
      return true;
    });
  }
  return chosen;
}

/** Writes the places into the text of the product list. Nothing else changes, so every product stays on its own line. */
export function writePlaces(text: string, chosen: Map<string, string[]>): string {
  const written = new Set<string>();
  const lines = text.split('\n').map((line) => {
    const id = /^\s*\{\s*"id":\s*"([^"]+)"/.exec(line)?.[1] ?? '';
    const codes = chosen.get(id);
    const empty = /"locations":\s*\[\s*\]/;
    if (!codes || !empty.test(line)) return line;
    written.add(id);
    return line.replace(empty, `"locations": [${codes.map((code) => `"${code}"`).join(', ')}]`);
  });
  const lost = [...chosen.keys()].filter((id) => !written.has(id));
  if (lost.length > 0) throw new Error(`Write each product on one line that starts with its id: ${lost.join(', ')}`);
  return lines.join('\n');
}

/** Splits the categories into one group for each aisle, in order, so that the aisles are about equally full. */
function splitByAisle(categories: Product[][], aisles: Place[][]): Product[][][] {
  const products = categories.flat().length;
  const places = aisles.flat().length;
  const before = (groups: unknown[][], count: number): number => groups.slice(0, count).flat().length;
  const ends = aisles.map((_, index) => {
    const wanted = (before(aisles, index + 1) / places) * products;
    const distances = Array.from({ length: categories.length + 1 }, (_, end) => Math.abs(before(categories, end) - wanted));
    return distances.indexOf(Math.min(...distances));
  });
  return ends.map((end, index) => categories.slice(ends[index - 1] ?? 0, end));
}

/** Divides whole things in proportion, with at least one for each as long as there are enough. */
export function shareOut(weights: number[], total: number): number[] {
  if (total < weights.length) return weights.map((_, index) => (index < total ? 1 : 0));
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((weight) => 1 + ((total - weights.length) * weight) / sum);
  const shares = exact.map(Math.floor);
  const byRemainder = exact.map((share, index) => ({ index, rest: share - shares[index]! })).toSorted((a, b) => b.rest - a.rest);
  const left = total - shares.reduce((a, b) => a + b, 0);
  for (const { index } of byRemainder.slice(0, left)) shares[index]!++;
  return shares;
}

/** How many places each product gets. Heavy ones come first, because fewer places suit them. */
function roomFor(products: Product[], free: FreePlaces): [Product, number][] {
  const [heavy, light] = [bestFirst(products.filter(isHeavy)), bestFirst(products.filter((each) => !isHeavy(each)))];
  // Room grows more slowly than sales, or a few products would take everything.
  const weights = (group: Product[]): number[] => group.map(({ sales }) => Math.sqrt(sales));
  const share = shareOut(weights([...heavy, ...light]), free.count).slice(0, heavy.length).reduce((a, b) => a + b, 0);
  const forHeavy = heavy.length === 0 ? 0 : Math.min(light.length === 0 ? free.count : share, free.lowCount);
  const deal = (group: Product[], count: number): [Product, number][] => {
    const counts = group.length > 0 ? shareOut(weights(group), count) : [];
    return group.map((product, index) => [product, counts[index]!]);
  };
  return [...deal(heavy, forHeavy), ...deal(light, free.count - forHeavy)];
}

/** Splits a number of places into rows on one shelf: 7 becomes 3, 3 and 1. */
function runsOf(count: number): number[] {
  return Array.from({ length: Math.ceil(count / LONGEST_RUN) }, (_, i) => Math.min(LONGEST_RUN, count - i * LONGEST_RUN));
}

function bestFirst(products: Product[]): Product[] {
  return products.toSorted((a, b) => b.sales - a.sales);
}

export function isHeavy({ weight }: Product): boolean {
  return weight > HEAVY.weight;
}

/** Whether a place is low enough for heavy products. */
export function isLow({ height }: Place): boolean {
  return height <= HEAVY.highest;
}

/** The places in a few bays that nobody has yet. */
class FreePlaces {
  /** From left to right along each shelf. */
  private readonly shelves: Place[][];
  private readonly end: number;

  constructor(places: Place[]) {
    this.shelves = [...Map.groupBy(places, ({ bay, height }) => `${bay} ${height}`).values()];
    this.end = Math.max(...places.map(({ space }) => space.x));
  }

  get count(): number {
    return this.shelves.flat().length;
  }

  /** How many are low enough for heavy products. */
  get lowCount(): number {
    return this.shelves.flat().filter(isLow).length;
  }

  fits(product: Product, length: number): boolean {
    return this.shelvesFor(product, length).length > 0;
  }

  /** Takes the best places in a row for a product, or splits them up if no shelf has room for all. */
  take(product: Product, length: number): string[] {
    const [shelf] = this.shelvesFor(product, length).toSorted((a, b) => this.cost(product, a[0]!) - this.cost(product, b[0]!));
    if (shelf) return shelf.splice(0, length).map(({ code }) => code);
    if (length === 1) throw new Error(`There is no place left for "${product.id}"`);
    return [...this.take(product, length - 1), ...this.take(product, 1)];
  }

  private shelvesFor(product: Product, length: number): Place[][] {
    return this.shelves.filter((shelf) => shelf.length >= length && (!isHeavy(product) || isLow(shelf[0]!)));
  }

  /** The effort of picking from a place, for choosing the easiest. Heavy products are easiest to slide off a low shelf. */
  private cost(product: Product, { height, space }: Place): number {
    const reaching = isHeavy(product) ? height : Math.abs(height - EASY_HEIGHT);
    return reaching + WALKING * (this.end - space.x);
  }
}
