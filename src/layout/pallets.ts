import { frontOf } from './front.ts';
import { LABEL_SIZE, type ShelfLocation } from './racks.ts';
import type { StoreNode } from './tree.ts';
import type { Box, Facing, RackDesign } from './types.ts';

/** A pallet on the floor, with one or more places for goods side by side on top. */
export interface Pallet {
  id: string;
  box: Box;
  facing: Facing;
  bins: string[];
}

/** The highest that goods are stacked on a pallet, so that people can reach the top. */
export const STACK_HEIGHT = 1.35;
/** Pallets have only one level, so it is always the first. */
const LEVEL = '01';

export function palletsIn(nodes: StoreNode[]): Pallet[] {
  return nodes.flatMap(({ id, box, facing, bins }) => (facing && bins ? [{ id, box, facing, bins }] : []));
}

/** Every place on a pallet, from left to right for someone who faces its front. */
export function palletLocations({ id, box, facing, bins }: Pallet, { floor }: RackDesign): ShelfLocation[] {
  const front = frontOf(box, facing);
  const width = front.width / bins.length;
  const top = box.up + box.height;
  return bins.map((bin, index) => {
    return {
      code: `${floor}-${id}-${LEVEL}-${bin}`,
      bay: id,
      facing,
      space: { ...front.area(index * width, 0, width, front.depth), up: top, height: STACK_HEIGHT },
      label: { ...front.at((index + 0.5) * width, 0), up: top - LABEL_SIZE.height / 2 - 0.004 },
    };
  });
}
