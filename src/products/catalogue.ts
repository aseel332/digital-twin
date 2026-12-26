import piles from '../../data/piles.json' with { type: 'json' };
import data from '../../data/products.json' with { type: 'json' };
import type { PacketPiles, PileList } from './piles.ts';
import type { Pack, Product, ProductList } from './types.ts';

const LIST = data as ProductList;

export const PRODUCTS: Product[] = LIST.products;

const PILES: PileList = piles;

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
