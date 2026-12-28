import { pigeonholesIn, type Pigeonhole } from '../layout/pigeonholes.ts';
import { buildObject, type StoreNode } from '../layout/tree.ts';
import type { Layout } from '../layout/types.ts';
import { seededRandom } from '../random.ts';
import { bagFor, ORDERS } from './orders.ts';

/** How far bags stand from the middle of their pigeonhole, as a share of the free space, and how far they are turned, in degrees. */
const UNTIDY = { along: 0.45, across: 0.6, turn: 3 } as const;

/** The same tree, with a bag in the pigeonhole of every order that waits for its rider. */
export function withBags(layout: Layout, node: StoreNode): StoreNode {
  const { id, box, facing = 'high', pigeonholes: design } = node;
  if (!design) return { ...node, children: node.children.map((child) => withBags(layout, child)) };
  const places = pigeonholesIn({ id, box, facing, design });
  const waiting = Object.entries(ORDERS).filter(([, { stage }]) => stage === 'waiting');
  return { ...node, children: waiting.map(([number, order]) => bagIn(layout, places[order.pigeonhole - 1]!, number, bagFor(order))) };
}

/** Nobody puts a bag exactly in the middle. Its label faces the riders, on the higher side of x. */
function bagIn(layout: Layout, { code, space }: Pigeonhole, order: string, type: string): StoreNode {
  const random = seededRandom(`bag ${order}`);
  const off = (most: number): number => (random() * 2 - 1) * most;
  const turn = off(UNTIDY.turn);
  const straight = { id: `bag-${order}`, type, facing: 'right', order, x: 0, y: 0, turn } as const;
  // Turned bags take up a little more space, so there is less left around them.
  const { box } = buildObject(layout, straight, { x: 0, y: 0, up: 0 });
  const free = { x: space.width - box.width, y: space.depth - box.depth };
  const corner = {
    x: space.x + (free.x / 2) * (1 + off(UNTIDY.along)) - box.x,
    y: space.y + (free.y / 2) * (1 + off(UNTIDY.across)) - box.y,
    up: space.up,
  };
  return { ...buildObject(layout, straight, corner), pigeonhole: code };
}
