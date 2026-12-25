import data from '../../data/products.json' with { type: 'json' };
import type { Pack, Product, ProductList } from './types.ts';

const LIST = data as ProductList;

export const PRODUCTS: Product[] = LIST.products;

export function packOf(product: Product): Pack {
  const pack = LIST.packs[product.pack];
  if (!pack) throw new Error(`"${product.id}" has unknown pack "${product.pack}"`);
  return pack;
}
