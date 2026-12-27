import { describe, expect, it } from 'vitest';
import { frontOf, isInFront } from '../../src/layout/front.ts';
import type { Facing, Rect } from '../../src/layout/types.ts';

/** Towards someone in front, and to the right as they see it. */
const DIRECTIONS: Record<Facing, { out: [number, number]; right: [number, number] }> = {
  high: { out: [0, 1], right: [1, 0] },
  low: { out: [0, -1], right: [-1, 0] },
  right: { out: [1, 0], right: [0, -1] },
  left: { out: [-1, 0], right: [0, 1] },
};
const FACINGS = Object.keys(DIRECTIONS) as Facing[];

describe.each(FACINGS)('something that faces %s', (facing) => {
  const { out, right } = DIRECTIONS[facing];
  const sideways = out[0] !== 0;
  const rect: Rect = { x: 3, y: 7, width: sideways ? 0.5 : 2, depth: sideways ? 2 : 0.5 };
  const front = frontOf(rect, facing);

  it('is measured from its front', () => {
    expect([front.width, front.depth]).toEqual([2, 0.5]);
    const corner = front.at(0, 0);
    const [across, inwards] = [front.at(1.5, 0), front.at(0, 0.4)];
    expect(across.x - corner.x).toBeCloseTo(1.5 * right[0]);
    expect(across.y - corner.y).toBeCloseTo(1.5 * right[1]);
    expect(inwards.x - corner.x).toBeCloseTo(-0.4 * out[0]);
    expect(inwards.y - corner.y).toBeCloseTo(-0.4 * out[1]);
  });

  it('has its corners at the corners of the area', () => {
    const corners = [front.at(0, 0), front.at(2, 0), front.at(2, 0.5), front.at(0, 0.5)];
    expect(new Set(corners.map(({ x, y }) => `${x} ${y}`)).size).toBe(4);
    for (const { x, y } of corners) {
      expect([rect.x, rect.x + rect.width]).toContain(x);
      expect([rect.y, rect.y + rect.depth]).toContain(y);
    }
  });

  it('gives areas on the floor plan', () => {
    const whole = front.area(0, 0, 2, 0.5);
    for (const key of ['x', 'y', 'width', 'depth'] as const) expect(whole[key]).toBeCloseTo(rect[key]);
    const part = front.area(0.2, 0.1, 0.6, 0.3);
    const middle = front.at(0.5, 0.25);
    expect(part.x + part.width / 2).toBeCloseTo(middle.x);
    expect(part.y + part.depth / 2).toBeCloseTo(middle.y);
    expect(sideways ? part.depth : part.width).toBeCloseTo(0.6);
  });

  it('turns a model that faces higher y the right way', () => {
    // A turn in Three.js takes higher z, which is y on the floor plan, towards higher x.
    expect(Math.sin(front.turn)).toBeCloseTo(out[0]);
    expect(Math.cos(front.turn)).toBeCloseTo(out[1]);
  });

  it('knows who is in front of it', () => {
    for (const other of FACINGS) {
      const [x, y] = DIRECTIONS[other].out;
      const middle = { x: rect.x + rect.width / 2, y: rect.y + rect.depth / 2 };
      expect(isInFront(rect, facing, { x: middle.x + 3 * x, y: middle.y + 3 * y }), other).toBe(other === facing);
    }
    expect(isInFront(rect, facing, { x: rect.x + rect.width / 2, y: rect.y + rect.depth / 2 })).toBe(false);
  });
});
