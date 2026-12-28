import type { Facing, Position, Rect } from './types.ts';

/** Racks, shelves and pallets as seen by someone who stands in front of them. */
export interface Front {
  /** From left to right. */
  width: number;
  /** From the front to the back. */
  depth: number;
  /** How far something that faces higher y has to turn to face the same way, in radians. */
  turn: number;
  /** A place on the floor plan, measured from the front left corner. */
  at(fromLeft: number, fromFront: number): { x: number; y: number };
  /** An area on the floor plan, measured in the same way. */
  area(fromLeft: number, fromFront: number, width: number, depth: number): Rect;
}

const TURNS: Record<Facing, number> = { high: 0, low: Math.PI, right: Math.PI / 2, left: -Math.PI / 2 };

/** How far something has to turn to face a side, in radians. */
export function turnTowards(facing: Facing = 'high'): number {
  return TURNS[facing];
}

export function frontOf({ x, y, width, depth }: Rect, facing: Facing): Front {
  const sideways = isSideways(facing);
  const at: Front['at'] = {
    high: (left: number, front: number) => ({ x: x + left, y: y + depth - front }),
    low: (left: number, front: number) => ({ x: x + width - left, y: y + front }),
    right: (left: number, front: number) => ({ x: x + width - front, y: y + depth - left }),
    left: (left: number, front: number) => ({ x: x + front, y: y + left }),
  }[facing];
  return {
    ...(sideways ? { width: depth, depth: width } : { width, depth }),
    turn: turnTowards(facing),
    at,
    area: (left, front, wide, deep) => {
      const [a, b] = [at(left, front), at(left + wide, front + deep)];
      return {
        ...{ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) },
        ...(sideways ? { width: deep, depth: wide } : { width: wide, depth: deep }),
      };
    },
  };
}

/** Whether something faces lower or higher x, so its width runs along y. */
export function isSideways(facing: Facing | undefined): boolean {
  return facing === 'left' || facing === 'right';
}

/** Whether a point is further forward than the front of something, or no more than `margin` behind it. */
export function isInFront({ x, y, width, depth }: Rect, facing: Facing, point: Pick<Position, 'x' | 'y'>, margin = 0): boolean {
  return {
    high: point.y > y + depth - margin,
    low: point.y < y + margin,
    right: point.x > x + width - margin,
    left: point.x < x + margin,
  }[facing];
}
