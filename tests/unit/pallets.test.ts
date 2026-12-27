import { describe, expect, it } from 'vitest';
import { boxContains, rectsOverlap } from '../../src/layout/geometry.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { palletLocations, STACK_HEIGHT, type Pallet } from '../../src/layout/pallets.ts';
import { bayOf, LABEL_SIZE } from '../../src/layout/racks.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { PRODUCTS } from '../../src/products/catalogue.ts';

const { pallets, equipment } = openScene(layout)!;
const zone = layout.zones.find(({ id }) => id === 'bulky')!;

describe('pallets in the bulky area', () => {
  it('stand in their zone, with room to walk between the rows', () => {
    expect(pallets.map(({ id }) => id)).toEqual(['B1-001', 'B1-002', 'B1-003', 'B1-004', 'B1-005']);
    for (const { id, box } of pallets) expect(rectsOverlap(box, zone), id).toBe(true);
    const [back, front] = [pallets.slice(0, 3), pallets.slice(3)].map((row) => row.map(({ box }) => box));
    expect(Math.min(...front!.map(({ y }) => y)) - Math.max(...back!.map(({ y, depth }) => y + depth))).toBeGreaterThan(0.9);
    // A way in from the corridor.
    expect(front![1]!.x - front![0]!.x - front![0]!.width).toBeGreaterThan(0.9);
  });

  it('can be moved, like everything else', () => {
    for (const { id } of pallets) expect(equipment.find((item) => item.id === id)?.handling.carries, id).toBeGreaterThan(1000);
  });

  it('hold a different product at every place', () => {
    for (const { code } of pallets.flatMap((pallet) => palletLocations(pallet, layout.racks))) {
      const own = PRODUCTS.filter(({ locations }) => locations.includes(code));
      expect(own, code).toHaveLength(1);
      expect(own[0]!.zone).toBe('bulky');
    }
  });

  it('open by themselves, with their goods', () => {
    const scene = openScene(layout, 'B1-004')!;
    expect(scene.pallets.map(({ id }) => id)).toEqual(['B1-004']);
    expect(scene.pallets[0]!.box).toMatchObject({ x: 0, y: 0, up: 0 });
    expect(scene.objects).toEqual([]);
  });
});

describe('palletLocations', () => {
  const pallet: Pallet = {
    ...{ id: 'B1-009', bins: ['A', 'B'], facing: 'high' },
    box: { x: 5, y: 2, up: 0, width: 1.2, depth: 1, height: 0.15 },
  };
  const [first, second] = palletLocations(pallet, layout.racks);

  it('gives every place its own code and part of the pallet', () => {
    expect([first!.code, second!.code]).toEqual(['L0-B1-009-01-A', 'L0-B1-009-01-B']);
    expect(bayOf(first!.code)).toBe('B1-009');
    expect(rectsOverlap(first!.space, second!.space)).toBe(false);
    const above = { ...pallet.box, up: 0.15, height: STACK_HEIGHT };
    for (const { space } of [first!, second!]) expect(boxContains(above, space)).toBe(true);
  });

  it('runs from left to right for someone who faces its front', () => {
    expect(first!.space.x).toBeLessThan(second!.space.x);
    const [left, right] = palletLocations({ ...pallet, facing: 'low' }, layout.racks);
    expect(left!.space.x).toBeGreaterThan(right!.space.x);
    expect(left!.label.y).toBe(2);
  });

  it('puts the label on the front edge of the wood', () => {
    for (const { label, space } of [first!, second!]) {
      expect(label.y).toBe(3);
      expect(label.x).toBeCloseTo(space.x + space.width / 2);
      expect(label.up + LABEL_SIZE.height / 2).toBeLessThan(0.15);
      // Below this are the openings for a pallet truck.
      expect(label.up - LABEL_SIZE.height / 2).toBeGreaterThan(0.08);
    }
  });
});
