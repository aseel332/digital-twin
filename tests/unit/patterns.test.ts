import type { DataTexture } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { rackBays } from '../../src/layout/racks.ts';
import { allNodes, buildTree } from '../../src/layout/tree.ts';
import { createDust } from '../../src/world/dust.ts';
import { smudgePattern } from '../../src/world/patterns.ts';

/** The brightness of every pixel, from 0 to 1, row by row. */
function shades({ image }: DataTexture): number[] {
  const data = image.data as Uint8Array;
  return Array.from({ length: data.length / 4 }, (_, i) => data[i * 4]! / 255);
}

describe('smudgePattern', () => {
  const pattern = smudgePattern();
  const { width, height } = pattern.image;
  const values = shades(pattern);

  it('has shiny and dull parts, but nothing like a mirror or chalk', () => {
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0.135);
    expect(Math.min(...values)).toBeLessThan(0.26);
    expect(Math.max(...values)).toBeGreaterThan(0.38);
    expect(Math.max(...values)).toBeLessThanOrEqual(0.505);
  });

  it('changes smoothly, also from one edge to the other, so it repeats without a seam', () => {
    const at = (x: number, y: number): number => values[(y % height) * width + (x % width)]!;
    let largest = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        largest = Math.max(largest, Math.abs(at(x + 1, y) - at(x, y)), Math.abs(at(x, y + 1) - at(x, y)));
      }
    }
    expect(largest).toBeLessThan(0.04);
  });
});

describe('createDust', () => {
  it('lies along the front of each rack, just above the floor', () => {
    const bays = rackBays(allNodes(buildTree(layout)));
    for (const facing of ['high', 'low'] as const) {
      const bay = bays.find((each) => each.facing === facing)!;
      const { geometry } = createDust([bay]);
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      expect(min.x).toBeCloseTo(bay.box.x);
      expect(max.x).toBeCloseTo(bay.box.x + bay.box.width);
      expect(min.y).toBeGreaterThan(0);
      expect(max.y).toBeLessThan(0.005);
      const front = facing === 'high' ? bay.box.y + bay.box.depth : bay.box.y;
      const [out, under] = facing === 'high' ? [max.z - front, front - min.z] : [front - min.z, max.z - front];
      expect(out).toBeCloseTo(0.2);
      expect(under).toBeCloseTo(0.1);
      // The thick side of the dust, at 0, is under the rack.
      const { position, uv } = geometry.attributes;
      for (let i = 0; i < position!.count; i++) {
        const inAisle = facing === 'high' ? position!.getZ(i) > front : position!.getZ(i) < front;
        expect(uv!.getY(i)).toBeCloseTo(inAisle ? 1 : 0);
      }
    }
  });
});
