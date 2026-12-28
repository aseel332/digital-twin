import { describe, expect, it } from 'vitest';
import { nodeBlocks, wallBlocks } from '../../src/layout/blocks.ts';
import { boxesOverlap } from '../../src/layout/geometry.ts';
import { buildObject, buildTree, findNode } from '../../src/layout/tree.ts';
import { STORE_LAYOUT } from '../../src/layout/store-layout.ts';
import type { Box, Wall } from '../../src/layout/types.ts';

const volume = (boxes: Box[]): number => boxes.reduce((sum, b) => sum + b.width * b.depth * b.height, 0);

describe('wallBlocks', () => {
  const wall: Wall = {
    id: 'w', x: 0, y: 2, width: 10, depth: 0.1,
    openings: [
      { id: 'b', kind: 'frame', from: 6, to: 7, height: 2 },
      { id: 'a', kind: 'frame', from: 1, to: 3, height: 2.4 },
    ],
  };

  it('leaves the openings empty and keeps the wall above them', () => {
    const blocks = wallBlocks(wall, 3);
    expect(volume(blocks)).toBeCloseTo((10 * 3 - 2 * 2.4 - 1 * 2) * 0.1);
    for (const { from, to, height } of wall.openings!) {
      const gap = { x: from, y: 2, up: 0, width: to - from, depth: 0.1, height };
      expect(blocks.some((block) => boxesOverlap(block, gap))).toBe(false);
    }
  });

  it('works for walls running down the plan', () => {
    const side: Wall = { id: 's', x: 2, y: 0, width: 0.1, depth: 10, openings: [{ id: 'd', kind: 'frame', from: 4, to: 5, height: 2 }] };
    expect(volume(wallBlocks(side, 3))).toBeCloseTo((10 * 3 - 2) * 0.1);
  });
});

describe('nodeBlocks', () => {
  const store = buildTree(STORE_LAYOUT);

  it('makes containers hollow', () => {
    for (const id of ['truck', 'produce-crate-1']) {
      const node = { ...findNode(store, id)!, children: [] };
      const blocks = nodeBlocks(node);
      const { box, inside } = node;
      expect(blocks.some((block) => boxesOverlap(block, inside!))).toBe(false);
      expect(volume(blocks)).toBeCloseTo(volume([box]) - volume([inside!]));
    }
  });

  it('leaves the back of the truck open', () => {
    const truck = findNode(store, 'truck')!;
    const { box, inside } = truck;
    const doorway = { ...inside!, x: box.x + box.width - 0.1, width: 0.1 };
    expect(nodeBlocks({ ...truck, children: [] }).some((block) => boxesOverlap(block, doorway))).toBe(false);
  });

  it('includes everything inside a container', () => {
    const box = { id: 'box', type: 'small-carton', x: 0, y: 0.1 };
    const crate = buildObject(STORE_LAYOUT, { id: 'crate', type: 'crate', x: 1, y: 1, contents: [box] }, { x: 0, y: 0, up: 0 });
    expect(new Set(nodeBlocks(crate).map((block) => block.id))).toEqual(new Set(['crate', 'box']));
  });
});
