import { describe, expect, it } from 'vitest';
import { BODY_RADIUS, isFree, moveBody, nearestFree, obstaclesFrom } from '../../src/player/collide.ts';

const AREA = { x: 0, y: 0, width: 10, depth: 10 };
const WALL = { x: 5, y: 0, width: 0.1, depth: 8 };

describe('moveBody', () => {
  it('stops at a wall', () => {
    const end = moveBody({ x: 4, y: 4 }, 3, 0, [WALL], AREA);
    expect(end.x).toBeCloseTo(5 - BODY_RADIUS);
    expect(end.y).toBeCloseTo(4);
  });

  it('cannot pass through a thin wall in one long move', () => {
    expect(moveBody({ x: 4, y: 4 }, 5, 0, [WALL], AREA).x).toBeLessThan(5);
    expect(moveBody({ x: 6, y: 4 }, -5, 0, [WALL], AREA).x).toBeGreaterThan(5.1);
  });

  it('slides along a wall when walking into it at an angle', () => {
    const end = moveBody({ x: 4.7, y: 4 }, 1, 1, [WALL], AREA);
    expect(end.x).toBeCloseTo(5 - BODY_RADIUS);
    expect(end.y).toBeCloseTo(5);
  });

  it('stays out of a corner', () => {
    const floor = { x: 0, y: 6, width: 5, depth: 0.1 };
    const end = moveBody({ x: 4, y: 5 }, 3, 3, [WALL, floor], AREA);
    expect(isFree(end, [WALL, floor], AREA)).toBe(true);
  });

  it('stays inside the area', () => {
    const end = moveBody({ x: 1, y: 1 }, -5, -5, [], AREA);
    expect(end).toEqual({ x: BODY_RADIUS, y: BODY_RADIUS });
  });
});

describe('nearestFree', () => {
  it('keeps a free spot, and leaves an occupied one', () => {
    expect(nearestFree({ x: 2, y: 2 }, [WALL], AREA)).toEqual({ x: 2, y: 2 });
    const moved = nearestFree({ x: 5.05, y: 4 }, [WALL], AREA);
    expect(isFree(moved, [WALL], AREA)).toBe(true);
    expect(Math.hypot(moved.x - 5.05, moved.y - 4)).toBeLessThan(0.5);
  });
});

describe('obstaclesFrom', () => {
  it('ignores what a person can step over or walk under', () => {
    const at = { x: 0, y: 0, width: 1, depth: 1 };
    const kerb = { ...at, up: 0, height: 0.03 };
    const crate = { ...at, up: 0, height: 0.3 };
    const doorTop = { ...at, up: 2.1, height: 1.3 };
    expect(obstaclesFrom([kerb, crate, doorTop])).toEqual([crate]);
  });
});
