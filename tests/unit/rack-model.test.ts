import type { BufferGeometry } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { RACK_PARTS, tieBeams } from '../../src/layout/racks.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { holePattern, steelPattern } from '../../src/world/patterns.ts';
import { createBayModel, tieBeamGeometry } from '../../src/world/rack-model.ts';

const { size, rack } = layout.types['rack-bay']!;
const model = createBayModel(size, rack!);
const open = layout.types['rack-bay-cold']!;

function bounds(geometry: BufferGeometry) {
  geometry.computeBoundingBox();
  return geometry.boundingBox!;
}

describe('createBayModel', () => {
  it('fills the size of a bay exactly', () => {
    const [panels, posts] = [bounds(model.panels!), bounds(model.posts)];
    expect(panels.min.x).toBeCloseTo(-size.width / 2);
    expect(panels.max.x).toBeCloseTo(size.width / 2);
    expect(panels.min.z).toBeCloseTo(-size.depth / 2);
    expect(posts.max.z).toBeCloseTo(size.depth / 2);
    expect(posts.min.y).toBeCloseTo(0);
    expect(posts.max.y).toBeCloseTo(size.height);
  });

  it('keeps the shelves behind the posts, with their tops at the planned heights', () => {
    const { position } = model.shelves.attributes;
    const heights = new Set(Array.from({ length: position!.count }, (_, i) => Number(position!.getY(i).toFixed(4))));
    for (const height of rack!.shelfHeights) expect(heights).toContain(height);
    expect(bounds(model.shelves).max.z).toBeCloseTo(size.depth / 2 - RACK_PARTS.postSteel);
    expect(bounds(model.shelves).max.x).toBeLessThan(size.width / 2);
  });

  it('sticks only the bolts out into the aisle, by less than a centimetre', () => {
    const front = bounds(model.bolts).max.z - size.depth / 2;
    expect(front).toBeGreaterThan(0);
    expect(front).toBeLessThan(0.01);
  });

  it('has no panels for open racks, but everything else', () => {
    const { panels, ...rest } = createBayModel(open.size, open.rack!);
    expect(panels).toBeUndefined();
    for (const [part, geometry] of Object.entries(rest)) expect(geometry.attributes.position!.count, part).toBeGreaterThan(0);
  });

  it.each(['rack-bay', 'rack-bay-cold', 'rack-bay-low'])('puts every bolt of a %s through a hole', (type) => {
    const { size, rack } = layout.types[type]!;
    const { position, uv } = createBayModel(size, rack!).posts.attributes;
    // The pattern repeats once per hole, with the hole in the middle.
    const holes = (up: number): number => {
      const bottom = Array.from({ length: position!.count }, (_, i) => i).find((i) => position!.getY(i) < 0.001)!;
      return uv!.getY(bottom) + up / RACK_PARTS.holeSpacing;
    };
    for (const height of rack!.shelfHeights) {
      expect((holes(height - RACK_PARTS.shelfEdge / 2) + 10) % 1).toBeCloseTo(0.5);
    }
  });
});

describe('tieBeamGeometry', () => {
  it('reaches across the aisles at the top of the racks', () => {
    const beams = tieBeams(layout);
    const { min, max } = bounds(tieBeamGeometry(beams));
    expect(min.z).toBeCloseTo(Math.min(...beams.map((beam) => beam.from)));
    expect(max.z).toBeCloseTo(Math.max(...beams.map((beam) => beam.to)));
    expect(max.y).toBeCloseTo(size.height);
  });
});

describe('patterns', () => {
  it('has a hole in the middle of solid steel', () => {
    const { data, width, height } = holePattern(RACK_PARTS.post, RACK_PARTS.holeSpacing).image;
    const at = (x: number, y: number): number =>
      data![(Math.floor(y * height) * width + Math.floor(x * width)) * 4 + 1]!;
    expect(at(0.5, 0.5)).toBe(0);
    for (const edge of [0, 0.999]) {
      expect(at(edge, 0.5)).toBe(255);
      expect(at(0.5, edge)).toBe(255);
    }
  });

  it('is the same every time', () => {
    expect(steelPattern().image.data).toEqual(steelPattern().image.data);
  });
});
