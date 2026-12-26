import { describe, expect, it } from 'vitest';
import { buildingParts, tubeBox, tubeLights } from '../../src/layout/building.ts';
import { boxContains, boxesOverlap } from '../../src/layout/geometry.ts';
import { LABEL_SIZE, mainAisles, RACK_PARTS, rackBays, rackSurfaces, shelfLocations, tieBeams } from '../../src/layout/racks.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { allNodes, buildTree } from '../../src/layout/tree.ts';
import type { Box } from '../../src/layout/types.ts';

const { racks: design, fittings, size, zones } = layout;
const bays = rackBays(allNodes(buildTree(layout)));
const locations = bays.flatMap((bay) => shelfLocations(bay, design));
const bayOf = (id: string) => bays.find((bay) => bay.id === id)!;
const locationOf = (code: string) => locations.find((location) => location.code === code)!;

describe('rackBays', () => {
  it('finds all 90 bays', () => {
    expect(bays).toHaveLength(90);
    expect(new Set(bays.map((bay) => bay.id)).size).toBe(90);
  });

  it('turns the front of every bay towards an open aisle', () => {
    const blocked = bays.filter(({ box, facing }) => {
      const inFront: Box = { ...box, y: facing === 'high' ? box.y + box.depth : box.y - 0.6, depth: 0.6 };
      return bays.some((other) => boxesOverlap(inFront, other.box));
    });
    expect(blocked.map((bay) => bay.id)).toEqual([]);
  });

  it('has racks on both sides of an aisle', () => {
    const sides = bays.filter((bay) => bay.id.startsWith('A1-')).map((bay) => bay.facing);
    expect(new Set(sides)).toEqual(new Set(['low', 'high']));
  });
});

describe('shelfLocations', () => {
  it('gives every location its own code', () => {
    expect(locations).toHaveLength(90 * 6 * 3);
    expect(new Set(locations.map((location) => location.code)).size).toBe(locations.length);
    for (const { code } of locations) expect(code).toMatch(/^L0-A\d-\d{3}-0[1-6]-[ABC]$/);
  });

  it('numbers shelves from the floor up, and bins from left to right', () => {
    const [bottom, top] = [locationOf('L0-A1-002-01-A'), locationOf('L0-A1-002-06-A')];
    expect(bottom.space.up).toBeCloseTo(0.1);
    expect(top.space.up).toBeCloseTo(1.8);

    for (const { id, facing } of bays) {
      const [a, b, c] = ['A', 'B', 'C'].map((bin) => locationOf(`L0-${id}-03-${bin}`));
      // Someone facing a shelf that faces higher y looks towards lower y, with higher x on their right.
      const toTheRight = facing === 'high' ? 1 : -1;
      expect(Math.sign(b!.space.x - a!.space.x), id).toBe(toTheRight);
      expect(Math.sign(c!.space.x - b!.space.x), id).toBe(toTheRight);
    }
  });

  it('keeps the space for products inside its bay, without overlaps', () => {
    for (const bay of bays) {
      const own = locations.filter((location) => location.bay === bay.id);
      expect(own).toHaveLength(18);
      for (const { code, space } of own) {
        expect(boxContains(bay.box, space), code).toBe(true);
        expect(space.height, code).toBeGreaterThan(0.25);
        const others = own.filter((other) => other.code !== code && boxesOverlap(other.space, space));
        expect(others.map((other) => other.code), code).toEqual([]);
      }
    }
  });

  it('puts each label on the front edge of its shelf, below its own products', () => {
    expect(LABEL_SIZE.height).toBeLessThan(RACK_PARTS.shelfEdge);
    for (const { code, bay, space, label, facing } of locations) {
      const { box } = bayOf(bay);
      const front = facing === 'high' ? box.y + box.depth : box.y;
      expect(Math.abs(label.y - front), code).toBeLessThan(0.005);
      expect(label.up + RACK_PARTS.shelfEdge / 2, code).toBeCloseTo(space.up);
      const [left, right] = [label.x - LABEL_SIZE.width / 2, label.x + LABEL_SIZE.width / 2];
      expect(left, code).toBeGreaterThan(space.x);
      expect(right, code).toBeLessThan(space.x + space.width);
    }
  });
});

describe('tieBeams', () => {
  const beams = tieBeams(layout);
  const boxes = beams.map(({ id, x, from, to, up }) => ({
    id,
    ...{ x, y: from, up, width: RACK_PARTS.post, depth: to - from, height: RACK_PARTS.post },
  }));

  it('crosses every aisle twice, from rack to rack', () => {
    expect(beams).toHaveLength(2 * (zones.find((zone) => zone.rackRows)!.rackRows!.length - 1));
    for (const { id, x, from, to } of beams) {
      const beside = bays.filter(({ box }) => x > box.x - 0.001 && x < box.x + box.width + 0.001);
      expect(beside.some(({ box }) => Math.abs(box.y + box.depth - from) < 0.001), id).toBe(true);
      expect(beside.some(({ box }) => Math.abs(box.y - to) < 0.001), id).toBe(true);
    }
  });

  it('leaves room to walk below, and misses the lights and ceiling beams', () => {
    const lamps = tubeLights(layout).map(tubeBox);
    const lowestBeam = size.height - Math.max(...fittings.beams.map(({ drop }) => drop));
    for (const beam of boxes) {
      expect(beam.up, beam.id).toBeGreaterThan(2);
      expect(lamps.some((lamp) => boxesOverlap(lamp, beam)), beam.id).toBe(false);
      expect(beam.up + beam.height, beam.id).toBeLessThan(lowestBeam);
    }
  });
});

describe('rackSurfaces', () => {
  const surfaces = rackSurfaces(bays, design);

  it('covers the back, both sides and all six shelves of every bay', () => {
    for (const { id, box } of bays) {
      const touching = surfaces.filter((surface) => boxesOverlap(surface, box));
      expect(touching.filter((surface) => surface.finish === 'shelf').length, id).toBeGreaterThanOrEqual(6);
      expect(touching.filter((surface) => surface.finish === 'rack-panel').length, id).toBeGreaterThanOrEqual(3);
    }
  });

  it('stays within the racks', () => {
    const parts = buildingParts(layout).filter((part) => part.finish === 'plaster');
    for (const surface of surfaces) expect(parts.some((part) => boxesOverlap(part, surface))).toBe(false);
    const middle = { x: 12, y: 6.95, up: 1, width: 0.01, depth: 0.01, height: 0.01 };
    expect(surfaces.some((surface) => boxesOverlap(surface, middle))).toBe(false);
  });

  it('works for one bay, and for none', () => {
    expect(rackSurfaces([bayOf('A1-002')], design)).toHaveLength(1 + 2 + 6);
    expect(rackSurfaces([], design)).toEqual([]);
  });
});

describe('mainAisles', () => {
  it('has an aisle between each pair of rack rows, with 20 bays facing it', () => {
    const { x, y, width, pitch, count, height } = mainAisles(layout);
    expect(count).toBe(4);
    for (let i = 0; i < count; i++) {
      const aisle: Box = { x, y: y + i * pitch, up: 0, width, depth: pitch, height };
      const own = bays.filter((bay) => boxContains(aisle, bay.box));
      expect(own.map(({ id }) => id.slice(0, 2))).toEqual(Array.from({ length: 20 }, () => `A${i + 1}`));
      // The racks start and end exactly where the aisle does.
      expect(Math.min(...own.map(({ box }) => box.y))).toBeCloseTo(aisle.y);
      expect(Math.max(...own.map(({ box }) => box.y + box.depth))).toBeCloseTo(aisle.y + pitch);
    }
  });

  it('says so when there are no racks', () => {
    expect(() => mainAisles({ ...layout, zones: [] })).toThrow('aisles');
  });
});
