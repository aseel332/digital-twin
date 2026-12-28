import { describe, expect, it } from 'vitest';
import { buildingParts, tubeBox, tubeLights } from '../../src/layout/building.ts';
import { boxContains, boxesOverlap } from '../../src/layout/geometry.ts';
import { LABEL_SIZE, mainAisles, RACK_PARTS, rackBays, rackSurfaces, shelfLocations, tieBeams } from '../../src/layout/racks.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { allNodes, buildTree } from '../../src/layout/tree.ts';
import type { Box, Facing } from '../../src/layout/types.ts';

const { racks: design, fittings, size, types, zones } = layout;
const bays = rackBays(allNodes(buildTree(layout)));
const locations = bays.flatMap((bay) => shelfLocations(bay, design));
const bayOf = (id: string) => bays.find((bay) => bay.id === id)!;
/** The bays in the main hall, which stand in rows. */
const inAisles = bays.filter(({ id }) => id.startsWith('A'));
const inRooms = bays.filter((bay) => !inAisles.includes(bay));
/** One step forward from each side, on the floor plan. */
const FORWARD: Record<Facing, [number, number]> = { high: [0, 1], low: [0, -1], right: [1, 0], left: [-1, 0] };
const locationOf = (code: string) => locations.find((location) => location.code === code)!;

describe('rackBays', () => {
  it('finds all 90 bays in the aisles, and 19 in the cold rooms', () => {
    expect(inAisles).toHaveLength(90);
    expect(inRooms).toHaveLength(19);
    expect(new Set(bays.map((bay) => bay.id)).size).toBe(bays.length);
    expect(new Set(inAisles.map(({ rack }) => rack.open))).toEqual(new Set([undefined]));
    expect(new Set(inRooms.map(({ rack }) => rack.open))).toEqual(new Set([true]));
  });

  it('turns the front of every bay towards an open aisle', () => {
    const blocked = bays.filter(({ id, box, facing }) => {
      const [x, y] = FORWARD[facing];
      const inFront: Box = { ...box, x: box.x + x * (0.5 + box.width) / 2, y: box.y + y * (0.5 + box.depth) / 2 };
      const walls = layout.walls.map((wall) => ({ ...wall, up: 0, height: 2 }));
      return [...bays.filter((each) => each.id !== id).map((each) => each.box), ...walls].some((other) => boxesOverlap(inFront, other));
    });
    expect(blocked.map((bay) => bay.id)).toEqual([]);
  });

  it('has racks on both sides of an aisle', () => {
    const sides = bays.filter((bay) => bay.id.startsWith('A1-')).map((bay) => bay.facing);
    expect(new Set(sides)).toEqual(new Set(['low', 'high']));
  });

  it('lines the back and both sides of every cold room, numbered from left to right', () => {
    for (const [room, own] of Map.groupBy(inRooms, ({ id }) => id.slice(0, 2))) {
      expect([...new Set(own.map(({ facing }) => facing))], room).toEqual(['right', 'high', 'left']);
      expect(own.map(({ id }) => id), room).toEqual(own.map((_, index) => `${room}-00${index + 1}`));
      // Someone who comes in and turns around once sees them in this order.
      const middle = { x: (Math.min(...own.map(({ box }) => box.x)) + Math.max(...own.map(({ box }) => box.x + box.width))) / 2, y: 2 };
      const angles = own.map(({ box }) => Math.atan2(box.x + box.width / 2 - middle.x, middle.y - box.y - box.depth / 2));
      expect(angles, room).toEqual(angles.toSorted((a, b) => a - b));
    }
  });

  it('only puts shelves where there are holes to bolt them to', () => {
    for (const [name, { rack, size: { height } }] of Object.entries(types)) {
      for (const [index, shelf] of (rack?.shelfHeights ?? []).entries()) {
        const holes = (shelf - rack!.shelfHeights[0]!) / RACK_PARTS.holeSpacing;
        expect(Math.abs(holes - Math.round(holes)), `${name} ${index}`).toBeLessThan(0.01);
        expect(shelf, name).toBeLessThan(height);
      }
    }
  });
});

describe('shelfLocations', () => {
  it('gives every location its own code', () => {
    expect(locations).toHaveLength((90 * 6 + 17 * 5 + 2 * 4) * 3);
    expect(new Set(locations.map((location) => location.code)).size).toBe(locations.length);
    for (const { code } of locations) expect(code).toMatch(/^L0-(A\d|FV|CH|FZ)-\d{3}-0[1-6]-[ABC]$/);
  });

  it('numbers shelves from the floor up, and bins from left to right', () => {
    const [bottom, top] = [locationOf('L0-A1-002-01-A'), locationOf('L0-A1-002-06-A')];
    expect(bottom.space.up).toBeCloseTo(0.1);
    expect(top.space.up).toBeCloseTo(1.8);

    for (const { id, facing } of bays) {
      const [a, b, c] = ['A', 'B', 'C'].map((bin) => locationOf(`L0-${id}-03-${bin}`));
      // Someone facing a shelf that faces higher y looks towards lower y, with higher x on their right.
      const [x, y] = FORWARD[facing];
      const toTheRight = (from: Box, to: Box): number => (to.x - from.x) * y - (to.y - from.y) * x;
      expect(toTheRight(a!.space, b!.space), id).toBeCloseTo((1.2 - 2 * RACK_PARTS.post) / 3);
      expect(toTheRight(b!.space, c!.space), id).toBeCloseTo((1.2 - 2 * RACK_PARTS.post) / 3);
    }
  });

  it('keeps the space for products inside its bay, without overlaps', () => {
    for (const bay of bays) {
      const own = locations.filter((location) => location.bay === bay.id);
      expect(own).toHaveLength(3 * bay.rack.shelfHeights.length);
      for (const { code, space } of own) {
        expect(boxContains(bay.box, space), code).toBe(true);
        expect(space.height, code).toBeGreaterThan(0.23);
        const others = own.filter((other) => other.code !== code && boxesOverlap(other.space, space));
        expect(others.map((other) => other.code), code).toEqual([]);
      }
    }
  });

  it('puts each label on the front edge of its shelf, below its own products', () => {
    expect(LABEL_SIZE.height).toBeLessThan(RACK_PARTS.shelfEdge);
    for (const { code, bay, space, label, facing } of locations) {
      const { box } = bayOf(bay);
      const [x, y] = FORWARD[facing];
      const toFront = (box.x + box.width / 2 - label.x) * x + (box.y + box.depth / 2 - label.y) * y + 0.45 / 2;
      expect(Math.abs(toFront), code).toBeLessThan(0.005);
      expect(label.up + RACK_PARTS.shelfEdge / 2, code).toBeCloseTo(space.up);
      const [along, from, wide] = x === 0 ? [label.x, space.x, space.width] : [label.y, space.y, space.depth];
      expect(along - LABEL_SIZE.width / 2, code).toBeGreaterThan(from);
      expect(along + LABEL_SIZE.width / 2, code).toBeLessThan(from + wide);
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
  const surfaces = rackSurfaces(bays);

  it('covers every shelf of every bay, and the back and both sides of those with panels', () => {
    for (const { id, box, rack } of bays) {
      const touching = surfaces.filter((surface) => boxesOverlap(surface, box));
      expect(touching.filter((surface) => surface.finish === 'shelf').length, id).toBeGreaterThanOrEqual(rack.shelfHeights.length);
      const panels = touching.filter((surface) => surface.finish === 'rack-panel').length;
      if (rack.open) expect(panels, id).toBe(0);
      else expect(panels, id).toBeGreaterThanOrEqual(3);
    }
  });

  it('ends every shelf where its bays end, even if the row goes on in the next room', () => {
    for (const shelf of surfaces.filter(({ finish }) => finish === 'shelf')) {
      const below = bays.filter(({ box }) => boxesOverlap(shelf, box));
      const [length, own] = [Math.max(shelf.width, shelf.depth), below.reduce((sum, { box }) => sum + Math.max(box.width, box.depth), 0)];
      expect(length, below.map(({ id }) => id).join()).toBeCloseTo(own);
    }
  });

  it('works for racks that face any way', () => {
    const shape = (facing: Facing) => {
      const { box, rack } = bayOf('A1-002');
      const sideways = facing === 'left' || facing === 'right';
      const turned = { ...box, x: 0, y: 0, ...(sideways && { width: box.depth, depth: box.width }) };
      return rackSurfaces([{ id: 'bay', box: turned, facing, rack }]);
    };
    for (const facing of ['low', 'high', 'left', 'right'] as const) {
      const [back, ...others] = shape(facing);
      expect(others, facing).toHaveLength(2 + 6);
      const [x, y] = FORWARD[facing];
      const sideways = x !== 0;
      expect(sideways ? back!.depth : back!.width, facing).toBeCloseTo(1.2);
      // The back is on the other side from the front.
      const at = sideways ? back!.x + back!.width / 2 : back!.y + back!.depth / 2;
      expect(Math.abs(at - (x + y > 0 ? 0 : 0.45)), facing).toBeLessThan(0.003);
      for (const end of others.slice(0, 2)) expect(sideways ? end.width : end.depth, facing).toBeCloseTo(0.45);
    }
  });

  it('stays within the racks', () => {
    const parts = buildingParts(layout).filter((part) => part.finish === 'plaster');
    for (const surface of surfaces) expect(parts.some((part) => boxesOverlap(part, surface))).toBe(false);
    const middle = { x: 12, y: 6.95, up: 1, width: 0.01, depth: 0.01, height: 0.01 };
    expect(surfaces.some((surface) => boxesOverlap(surface, middle))).toBe(false);
  });

  it('works for one bay, and for none', () => {
    expect(rackSurfaces([bayOf('A1-002')])).toHaveLength(1 + 2 + 6);
    expect(rackSurfaces([])).toEqual([]);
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
