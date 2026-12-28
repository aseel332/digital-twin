import { describe, expect, it } from 'vitest';
import { rectContains } from '../../src/layout/geometry.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { buildTree } from '../../src/layout/tree.ts';
import { CLEAR_VIEW, clearDistance, startingView } from '../../src/player/viewpoint.ts';

const zones = buildTree(layout).children;

describe('startingView', () => {
  it.each(zones.map((zone) => zone.id))('has a clear view when %s opens', (id) => {
    const scene = openScene(layout, id)!;
    expect(clearDistance(startingView(scene), scene.blocks)).toBeGreaterThanOrEqual(CLEAR_VIEW);
  });

  it('faces the objects in a zone', () => {
    for (const zone of zones.filter((candidate) => candidate.children.length > 0)) {
      const { from, to } = startingView(openScene(layout, zone.id)!);
      const facing = Math.atan2(to.y - from.y, to.x - from.x);
      const ahead = zone.children.filter(({ box }) => {
        const angle = Math.atan2(box.y + box.depth / 2 - from.y, box.x + box.width / 2 - from.x);
        return Math.cos(angle - facing) > Math.cos(Math.PI / 5);
      });
      expect(ahead.length, zone.id).toBeGreaterThan(0);
    }
  });

  it('starts just inside the door of a cold room', () => {
    for (const id of ['produce', 'chiller', 'freezer']) {
      const { box } = zones.find((zone) => zone.id === id)!;
      const { from, to } = startingView(openScene(layout, id)!);
      expect(rectContains(box, from.x, from.y), id).toBe(true);
      expect(box.y + box.depth - from.y, id).toBeLessThan(0.8);
      expect(to.y, id).toBeLessThan(from.y);
    }
  });

  it('looks into the open back of the truck', () => {
    const { from, to } = startingView(openScene(layout, 'truck-bay')!);
    expect(from.x).toBeGreaterThan(0);
    expect(to.x).toBeLessThan(from.x);
    const alone = openScene(layout, 'truck')!;
    const [{ box }] = alone.trucks as [typeof alone.trucks[number]];
    expect(startingView(alone).from.x).toBeGreaterThan(box.x + box.width + 1);
    expect(startingView(alone).from.y).toBeCloseTo(box.y + box.depth / 2);
  });
});

describe('clearDistance', () => {
  const block = { id: 'b', colour: '#000', x: 5, y: -1, width: 1, depth: 2, up: 0, height: 2 };
  const view = { from: { x: 0, y: 0 }, to: { x: 1, y: 0, up: 1.4 } };

  it('measures to the first block ahead', () => {
    expect(clearDistance(view, [{ ...block, x: 8 }, block])).toBe(5);
  });

  it('ignores blocks behind, to the side, or below eye level', () => {
    const others = [{ ...block, x: -5 }, { ...block, y: 3 }, { ...block, height: 0.9 }];
    expect(clearDistance(view, others)).toBe(Infinity);
  });
});
