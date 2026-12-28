import data from '../../data/orders.json' with { type: 'json' };
import type { Batch } from '../layout/types.ts';
import { packOf, productById } from '../products/catalogue.ts';

/** One customer's order. */
export interface Order {
  /** How far it has come: picked into a crate, being packed, in a closed bag on a packing table, or waiting for its rider. */
  stage: 'picked' | 'packing' | 'packed' | 'waiting';
  /** The number of the pigeonhole that it goes to. */
  pigeonhole: number;
  /** How many of each product, by the product's ID. */
  goods: Record<string, number>;
}

/** Every order that is in the store right now, by its number. */
export const ORDERS = data as Record<string, Order>;

/** One paper bag, with its top folded over further when there is less in it. */
const BAGS = { full: 'packed-bag', low: 'low-packed-bag' } as const;
/** The most that goes into a low bag: litres, and the height of whatever has to stay upright. */
const LOW = { holds: 4, height: 0.2 } as const;

export function orderBy(number: string): Order {
  const order = ORDERS[number];
  if (!order) throw new Error(`There is no order "${number}" in data/orders.json`);
  return order;
}

export function goodsOf({ goods }: Order): Batch[] {
  return Object.entries(goods).map(([product, count]) => ({ product, count }));
}

export function itemsIn(order: Order): number {
  return goodsOf(order).reduce((sum, { count }) => sum + count, 0);
}

/** In kilograms, without the bag. */
export function weightOf(order: Order): number {
  return goodsOf(order).reduce((sum, { product, count }) => sum + count * productById(product).weight, 0);
}

/** How many litres its products take up, as if they were all square boxes. */
export function litresOf(order: Order): number {
  return goodsOf(order).reduce((sum, { product, count }) => {
    const { width, depth, height } = productById(product).size;
    return sum + count * width * depth * height * 1000;
  }, 0);
}

/** Whether a type of thing is a closed bag with a whole order in it. */
export function isClosedBag(type: string): boolean {
  return Object.values<string>(BAGS).includes(type);
}

/** The type of bag that it is packed in. */
export function bagFor(order: Order): string {
  const tallest = Math.max(0, ...goodsOf(order).map(({ product }) => productById(product)).filter((product) => packOf(product).upright).map(({ size }) => size.height));
  return litresOf(order) > LOW.holds || tallest > LOW.height ? BAGS.full : BAGS.low;
}
