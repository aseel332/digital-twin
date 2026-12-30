import type { Equipment } from '../../src/layout/equipment.ts';
import { STORE_LAYOUT } from '../../src/layout/store-layout.ts';

/** Whether something is as high as the top of another thing, or has its foot in the rim of a crate of the same type. */
export function standsOn(item: Equipment, below: Equipment): boolean {
  const top = below.up + below.size.height;
  const { stacks } = STORE_LAYOUT.types[item.type]!;
  const same = item.type === below.type && item.x === below.x && item.y === below.y && item.turn === below.turn;
  return [0, ...(stacks && same ? [stacks.into] : [])].some((into) => Math.abs(top - into - item.up) < 1e-6);
}
