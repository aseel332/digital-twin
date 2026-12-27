import type { DataTexture } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { rackBays } from '../../src/layout/racks.ts';
import { allNodes, buildTree } from '../../src/layout/tree.ts';
import { createDust } from '../../src/world/dust.ts';
import { ribPattern, smudgePattern } from '../../src/world/patterns.ts';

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

describe('ribPattern', () => {
  it('leans towards the middle on both sides of a groove, and is flat everywhere else', () => {
    const { image } = ribPattern();
    const data = image.data as Uint8Array;
    const directions = Array.from({ length: image.width }, (_, x) => [0, 1, 2].map((i) => (data[x * 4 + i]! / 255) * 2 - 1));
    for (const [across, along, out] of directions) {
      expect(Math.hypot(across!, along!, out!)).toBeCloseTo(1, 1);
      expect(along).toBeCloseTo(0, 1);
    }
    const leans = directions.map(([across]) => across!);
    const half = image.width / 2;
    expect(Math.max(...leans.slice(0, half))).toBeGreaterThan(0.3);
    expect(Math.min(...leans.slice(half))).toBeLessThan(-0.3);
    expect(Math.min(...leans.slice(0, half))).toBeGreaterThan(-0.01);
    // Most of a panel is flat, and so are both ends, so that ribs join without a seam.
    expect(leans.filter((lean) => Math.abs(lean) < 0.01).length).toBeGreaterThan(image.width * 0.75);
    expect(Math.abs(leans[0]!) + Math.abs(leans.at(-1)!)).toBeLessThan(0.02);
  });
});

describe('createDust', () => {
  it('lies along the front of each rack, just above the floor', () => {
    const bays = rackBays(allNodes(buildTree(layout)));
    for (const facing of ['high', 'low', 'left', 'right'] as const) {
      const bay = bays.find((each) => each.facing === facing)!;
      const { geometry } = createDust([bay]);
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      const { x, y, width, depth } = bay.box;
      const sideways = facing === 'left' || facing === 'right';
      expect(sideways ? min.z : min.x).toBeCloseTo(sideways ? y : x);
      expect(sideways ? max.z : max.x).toBeCloseTo(sideways ? y + depth : x + width);
      expect(min.y).toBeGreaterThan(0);
      expect(max.y).toBeLessThan(0.005);
      const towardsHigher = facing === 'high' || facing === 'right';
      const front = { high: y + depth, low: y, right: x + width, left: x }[facing];
      const [low, high] = sideways ? [min.x, max.x] : [min.z, max.z];
      const [out, under] = towardsHigher ? [high - front, front - low] : [front - low, high - front];
      expect(out).toBeCloseTo(0.2);
      expect(under).toBeCloseTo(0.1);
      // The thick side of the dust, at 0, is under the rack.
      const { position, uv } = geometry.attributes;
      for (let i = 0; i < position!.count; i++) {
        const at = sideways ? position!.getX(i) : position!.getZ(i);
        expect(uv!.getY(i)).toBeCloseTo(at > front === towardsHigher ? 1 : 0);
        // Metres along the row, so that neighbours match.
        expect(uv!.getX(i)).toBeCloseTo(sideways ? position!.getZ(i) : position!.getX(i));
      }
    }
  });
});
