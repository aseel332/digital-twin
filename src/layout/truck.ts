import type { StoreNode } from './tree.ts';
import type { Box } from './types.ts';

/** A small delivery truck. Its back, at the high end of x, is open. */
export interface Truck {
  id: string;
  /** From the ground to the roof of the part that carries the load. */
  box: Box;
  /** The hollow part, where the load is. */
  inside: Box;
}

/** Trolleys carry loads too, but people can push them around. */
export function isTruck({ load, inside, handling }: Pick<StoreNode, 'load' | 'inside' | 'handling'>): boolean {
  return load !== undefined && inside !== undefined && !handling;
}

/** The driver's cab: narrower and lower than the rest, with a gap behind it. */
const CAB = { gap: 0.06, length: 1.45, height: 2.16, narrower: 0.07 } as const;

export function cabOf({ box }: Truck): Box {
  return {
    ...{ x: box.x - CAB.gap - CAB.length, y: box.y + CAB.narrower, up: 0 },
    ...{ width: CAB.length, depth: box.depth - 2 * CAB.narrower, height: CAB.height },
  };
}
