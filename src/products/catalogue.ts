import heaps from '../../data/heaps.json' with { type: 'json' };
import piles from '../../data/piles.json' with { type: 'json' };
import data from '../../data/products.json' with { type: 'json' };
import { bayOf } from '../layout/racks.ts';
import type { Size } from '../layout/types.ts';
import type { HeapList, ProduceHeaps } from './heaps.ts';
import type { PacketPiles, PiledPacket, PileList } from './piles.ts';
import type { Pack, Product, ProductList } from './types.ts';

const LIST = data as ProductList;

export const PRODUCTS: Product[] = LIST.products;

const PILES: PileList = piles;
const HEAPS = heaps as HeapList;

export function productById(id: string): Product {
  const product = PRODUCTS.find((each) => each.id === id);
  if (!product) throw new Error(`There is no product "${id}"`);
  return product;
}

/** The categories in each rack bay, once for every location. */
const CATEGORIES = Map.groupBy(
  PRODUCTS.flatMap(({ category, locations }) => locations.map((code) => ({ bay: bayOf(code), category }))),
  ({ bay }) => bay,
);

const BY_LOCATION = new Map(PRODUCTS.flatMap((product) => product.locations.map((code) => [code, product] as const)));

export function productAt(code: string): Product | undefined {
  return BY_LOCATION.get(code);
}

/** What the sign on a rack bay says: the category that fills most of it, if there is one. */
export function titleOf(bay: string): string {
  const own = CATEGORIES.get(bay);
  if (!own) return 'Empty';
  const [[title, places]] = [...Map.groupBy(own, ({ category }) => category)].toSorted(([, a], [, b]) => b.length - a.length) as [[string, unknown[]]];
  return places.length > own.length / 2 ? title : 'Best sellers';
}

export function packOf(product: Product): Pack {
  const pack = LIST.packs[product.pack];
  if (!pack) throw new Error(`"${product.id}" has unknown pack "${product.pack}"`);
  return pack;
}

/** The product whose print can be seen: the bottles in a case, and the product itself for everything else. */
export function printedProduct(product: Product): Product {
  return product.holds ? productById(product.holds.product) : product;
}

/** How the bottles in a case stand. */
export function caseGrid({ id, size, holds }: Product): { across: number; deep: number } {
  if (!holds) throw new Error(`"${id}" is a case without bottles`);
  const across = Math.round(size.width / productById(holds.product).size.width);
  return { across, deep: holds.count / across };
}

/** Whether it has flat sides, instead of round ones that can face any way. */
export function isBoxy(product: Product): boolean {
  return ['box', 'case'].includes(packOf(product).shape);
}

/** The simulated piles of the kind of packet that a product comes in. */
export function pilesOf({ id, pack }: Product): PacketPiles {
  const found = PILES[pack];
  if (!found) throw new Error(`"${id}" has no piles of "${pack}". Run "npm run packets"`);
  return found;
}

/** Packets that lay on the floor of their pile. The others are bent around what was below them, so they don't fit anywhere else. */
export function flatPacketsOf(product: Product): PiledPacket[] {
  return pilesOf(product).piles.flat().filter(({ on }) => on.length === 0);
}

/** How much bigger a packet is than its model, which lies on its back. */
export function packetScale(product: Product): Size {
  const { size } = pilesOf(product);
  return {
    width: product.size.width / size.width,
    depth: product.size.height / size.height,
    height: product.size.depth / size.depth,
  };
}

/** The simulated heaps of a fruit or vegetable. */
export function heapsOf({ id }: Product): ProduceHeaps {
  const found = HEAPS[id];
  if (!found) throw new Error(`"${id}" has no heaps. Run "npm run produce"`);
  return found;
}

/** Which part of produce.webp has its skin. The parts are in the same order as the heaps. */
export function sheetNumberOf({ id }: Product): number {
  return Object.keys(HEAPS).indexOf(id);
}
