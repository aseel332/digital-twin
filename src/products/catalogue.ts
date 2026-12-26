import piles from '../../data/piles.json' with { type: 'json' };
import data from '../../data/products.json' with { type: 'json' };
import type { PacketPiles, PileList } from './piles.ts';
import type { Pack, Product, ProductList } from './types.ts';

const LIST = data as ProductList;

export const PRODUCTS: Product[] = LIST.products;

const PILES: PileList = piles;

export function productById(id: string): Product {
  const product = PRODUCTS.find((each) => each.id === id);
  if (!product) throw new Error(`There is no product "${id}"`);
  return product;
}

/** The category that most of a rack bay is for. */
export function categoryOf(bay: string): string | undefined {
  const categories = PRODUCTS.flatMap(({ category, locations }) =>
    locations.filter((code) => code.includes(`-${bay}-`)).map(() => category),
  );
  const count = (category: string): number => categories.filter((each) => each === category).length;
  return categories.toSorted((a, b) => count(b) - count(a))[0];
}

export function packOf(product: Product): Pack {
  const pack = LIST.packs[product.pack];
  if (!pack) throw new Error(`"${product.id}" has unknown pack "${product.pack}"`);
  return pack;
}

/** The simulated piles of the kind of packet that a product comes in. */
export function pilesOf({ id, pack }: Product): PacketPiles {
  const found = PILES[pack];
  if (!found) throw new Error(`"${id}" has no piles of "${pack}". Run "npm run packets"`);
  return found;
}
