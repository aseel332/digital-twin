import { LABEL_SIZE, type ShelfLocation } from './racks.ts';
import type { StoreNode } from './tree.ts';
import type { Box, RackDesign, Side } from './types.ts';

/** A pallet on the floor, with one or more places for goods side by side on top. */
export interface Pallet {
  id: string;
  box: Box;
  facing: Side;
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
  const sign = facing === 'high' ? 1 : -1;
  const width = box.width / bins.length;
  const top = box.up + box.height;
  return bins.map((bin, index) => {
    const middle = box.x + box.width / 2 + sign * (index - (bins.length - 1) / 2) * width;
    return {
      code: `${floor}-${id}-${LEVEL}-${bin}`,
      bay: id,
      facing,
      space: { x: middle - width / 2, y: box.y, up: top, width, depth: box.depth, height: STACK_HEIGHT },
      label: {
        x: middle,
        y: facing === 'high' ? box.y + box.depth : box.y,
        up: top - LABEL_SIZE.height / 2 - 0.004,
      },
    };
  });
}
