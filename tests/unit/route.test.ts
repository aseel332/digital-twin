import { describe, expect, it } from 'vitest';
import { BODY_RADIUS, isFree } from '../../src/player/collide.ts';
import { routeFinder } from '../../src/player/route.ts';
import { lengthOf, pointAlong } from '../../src/player/tour.ts';
import type { Rect } from '../../src/layout/types.ts';

const AREA: Rect = { x: -2, y: 1, width: 10, depth: 8 };
const [START, END] = [{ x: 0, y: 5 }, { x: 6, y: 5 }];
/** A wall across the area, with a door in it. */
const wallWithDoor = (from: number, to: number): Rect[] => [
  { x: 3, y: 1, width: 0.1, depth: from - 1 },
  { x: 3, y: to, width: 0.1, depth: 9 - to },
];

/** The least distance to any obstacle on the whole way. */
function tightest(route: { x: number; y: number }[], obstacles: Rect[]): number {
  let least = Infinity;
  for (let gone = 0; gone <= lengthOf(route); gone += 0.01) {
    const { x, y } = pointAlong(route, gone);
    for (const { x: left, y: top, width, depth } of obstacles) {
      least = Math.min(least, Math.hypot(Math.max(left - x, 0, x - left - width), Math.max(top - y, 0, y - top - depth)));
    }
  }
  return least;
}

describe('routeFinder', () => {
  it('goes straight where nothing is in the way', () => {
    expect(routeFinder([], AREA)(START, END)).toEqual([START, END]);
    expect(routeFinder([], AREA)(START, START)).toEqual([START, START]);
  });

  it('goes through a door, without touching its sides', () => {
    const walls = wallWithDoor(7, 7.9);
    const route = routeFinder(walls, AREA)(START, END)!;
    expect([route[0], route.at(-1)]).toEqual([START, END]);
    expect(tightest(route, walls)).toBeGreaterThan(BODY_RADIUS);
    // Not much longer than a string pulled tight around the edge of the door.
    expect(lengthOf(route)).toBeLessThan(2 * Math.hypot(3, 2.3) + 0.4);
    expect(route.length).toBeLessThan(10);
  });

  it('finds no way where a body does not fit, or that ends inside something', () => {
    expect(routeFinder(wallWithDoor(7, 7.4), AREA)(START, END)).toBeUndefined();
    expect(routeFinder([{ x: 3, y: 1, width: 0.1, depth: 8 }], AREA)(START, END)).toBeUndefined();
    expect(routeFinder([{ x: 5, y: 4, width: 2, depth: 2 }], AREA)(START, END)).toBeUndefined();
    expect(routeFinder([], AREA)(START, { x: 20, y: 5 })).toBeUndefined();
  });

  it('does not slip between two things that meet at their corners', () => {
    const corners = [{ x: -2, y: 1, width: 5, depth: 4 }, { x: 3, y: 5, width: 5, depth: 4 }];
    expect(routeFinder(corners, AREA)({ x: 0, y: 7 }, { x: 6, y: 3 })).toBeUndefined();
  });

  it('keeps away from things where there is room for it', () => {
    const box = [{ x: 2, y: 4, width: 2, depth: 2 }];
    const route = routeFinder(box, AREA)(START, END)!;
    expect(tightest(route, box)).toBeGreaterThan(0.4);
    for (const point of route) expect(isFree(point, box, AREA)).toBe(true);
  });
});
