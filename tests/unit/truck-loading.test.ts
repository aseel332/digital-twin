import { describe, expect, it } from 'vitest';
import { crateWorld, fillCrate, typeOf } from '../../scripts/truck/fill.ts';
import { loadTruck, worldOf } from '../../scripts/truck/load.ts';
import { pack, type Piece, type Way } from '../../scripts/truck/packing.ts';
import { type Body, cornersOf, Simulation, toMujoco, type World } from '../../scripts/truck/physics.ts';
import { extentsOf } from '../../scripts/truck/shapes.ts';
import loads from '../../data/loads.json' with { type: 'json' };
import { boxesOverlap, boxContains } from '../../src/layout/geometry.ts';
import { crooked, UPRIGHT } from '../../src/layout/rotation.ts';
import type { Box, Position } from '../../src/layout/types.ts';
import { PARCEL_SORTS, sortOf } from '../../src/parcels/parcels.ts';
import { readItem } from '../../src/parcels/saved.ts';
import type { LoadList } from '../../src/parcels/types.ts';

const { fills, loads: saved } = loads as LoadList;
const apart = (a: Position, b: Position): number => Math.hypot(a.x - b.x, a.y - b.y, a.up - b.up);

/** How far each thing moves in a world that is left alone. */
function moves(world: World, seconds: number): number[] {
  const simulation = new Simulation(world);
  const poses = simulation.run(seconds).poses();
  simulation.close();
  return poses.map(({ place }, i) => apart(place, world.bodies[i]!.place)).toSorted((a, b) => a - b);
}

describe('Simulation', () => {
  const size = { width: 0.4, depth: 0.3, height: 0.2 };
  const box = (name: string, more: Partial<Body>): Body => ({
    ...{ name, shape: { kind: 'box', size }, weight: 5, friction: 0.4, place: { x: 0, y: 0, up: 0 }, rotation: UPRIGHT }, ...more,
  });
  const floor = { name: 'floor', friction: 0.4, x: -3, y: -3, up: -0.1, width: 6, depth: 6, height: 0.1 };
  const world = (...bodies: Body[]): World => ({ name: 'test', bodies, barriers: [floor], step: 0.004 });

  it('drops things onto each other, and knows what rests on what', () => {
    const simulation = new Simulation(world(box('low', { place: { x: 1, y: 0.5, up: 0.05 } }), box('high', { place: { x: 1.02, y: 0.5, up: 0.3 } })));
    simulation.run(1);
    const [low, high] = simulation.poses();
    expect(low!.place).toMatchObject({ x: expect.closeTo(1, 2), y: expect.closeTo(0.5, 2), up: expect.closeTo(0, 2) });
    expect(high!.place.up).toBeCloseTo(0.2, 2);
    expect(simulation.supports()).toEqual([[], [0]]);
    expect(simulation.speed()).toBeLessThan(0.01);
    simulation.close();
  });

  it('keeps the axes of the floor plan, for places and for turns', () => {
    const rotation = crooked(0.5, 0.8);
    const tipped = new Simulation(world(box('tipped', { place: { x: 1, y: -0.7, up: 1 }, rotation })));
    const [pose] = tipped.poses();
    expect(pose!.place).toEqual({ x: 1, y: -0.7, up: 1 });
    for (const axis of ['x', 'y', 'up', 'w'] as const) expect(pose!.rotation[axis]).toBeCloseTo(rotation[axis], 4);
    tipped.close();
    // Pulled towards higher y, something that is not held goes there.
    const pulled = new Simulation(world(box('free', { place: { x: 0, y: 0, up: 1 } }))).run(0.2, () => ({ x: 0.2, y: 0.5, up: 0 }));
    const { x, y, up } = pulled.poses()[0]!.place;
    expect([x, y, up]).toEqual([expect.closeTo(0.04, 2), expect.closeTo(0.1, 2), expect.closeTo(1, 2)]);
    pulled.close();
  });

  it('slides things only when the pull is stronger than their grip', () => {
    const slide = (pull: number): number => {
      const simulation = new Simulation(world(box('box', {}))).run(1, () => ({ x: pull, y: 0, up: -1 }));
      const { x } = simulation.poses()[0]!.place;
      simulation.close();
      return x;
    };
    expect(slide(0.3)).toBeLessThan(0.02);
    expect(slide(0.6)).toBeGreaterThan(0.3);
  });

  it('writes files with a name for everything', () => {
    const text = toMujoco(world(box('low', {}), box('crate', { shape: { kind: 'crate', size, wall: 0.02, floor: 0.02, goods: 0.1 } })));
    expect(text).toMatch(/^<mujoco model="test">/);
    expect(text).toContain('<body name="low"');
    expect(text).toContain('<geom type="box" pos="0 0 -0.05" size="3 3 0.05" name="floor"');
    expect(text.match(/<freejoint\/>/g)).toHaveLength(2);
    expect(() => new Simulation(world(box('same', {}), box('same', {})))).toThrow();
  });
});

describe('pack', () => {
  const space: Box = { x: 0, y: 0, up: 0, width: 1.2, depth: 1, height: 1 };
  const way: Way = { gap: 0.01, top: 1, support: 0.7, careful: true, score: ({ x, y, up }) => up * 10 + x + y };
  const piece = (id: string, more: Partial<Piece> = {}): Piece => ({ id, size: { width: 0.3, depth: 0.3, height: 0.2 }, weight: 5, carries: 20, ...more });

  it('leaves no overlaps, nothing outside, and nothing without support', () => {
    const pieces = Array.from({ length: 60 }, (_, i) => piece(`${i}`, { size: { width: 0.2 + (i % 4) * 0.07, depth: 0.25, height: 0.1 + (i % 3) * 0.05 } }));
    const packed = pack(pieces, space, way);
    expect(packed.length).toBeGreaterThan(30);
    packed.forEach(({ box, piece: { id } }, i) => {
      expect(boxContains(space, box), id).toBe(true);
      expect(packed.slice(i + 1).filter((other) => boxesOverlap(box, other.box)).map((other) => other.piece.id), id).toEqual([]);
      if (box.up > 0) expect(packed.some((other) => Math.abs(other.box.up + other.box.height - box.up) < 0.01), id).toBe(true);
    });
  });

  it('never puts more on something than it can carry, all the way down', () => {
    const narrow = { ...space, width: 0.33, depth: 0.33, height: 3 };
    const tall = { ...way, top: 3 };
    expect(pack(Array.from({ length: 9 }, (_, i) => piece(`${i}`)), narrow, tall)).toHaveLength(5);
    expect(pack(Array.from({ length: 9 }, (_, i) => piece(`${i}`)), narrow, { ...tall, careful: false })).toHaveLength(9);
    expect(pack([piece('eggs', { carries: 0 }), piece('rice')], narrow, tall).map((each) => each.piece.id)).toEqual(['eggs']);
  });

  it('puts nothing on an open crate that would fall in', () => {
    const narrow = { ...space, width: 0.42, depth: 0.62 };
    const crate = piece('crate', { size: { width: 0.4, depth: 0.6, height: 0.3 }, rim: 0.02 });
    const on = (size: Piece['size']): number => pack([crate, piece('next', { size })], narrow, way).length;
    expect(on({ width: 0.4, depth: 0.6, height: 0.3 })).toBe(2);
    // Reaches from one rim to the other.
    expect(on({ width: 0.4, depth: 0.45, height: 0.3 })).toBe(2);
    expect(on({ width: 0.3, depth: 0.3, height: 0.3 })).toBe(1);
  });
});

describe('fillCrate', () => {
  it('gives the same crate every time, and it is the one that is saved', () => {
    const again = fillCrate('cooking', typeOf('crate'), 1).fill;
    expect(again).toEqual(fillCrate('cooking', typeOf('crate'), 1).fill);
    expect(again.products).toEqual(fills['cooking-1']!.products);
    expect(again.items.length).toBe(fills['cooking-1']!.items.length);
  });

  it('packs crates that keep still when they are opened in MuJoCo', () => {
    for (const [name, type] of [['staples-1', 'crate'], ['cooking-1', 'crate'], ['milk-1', 'milk-crate'], ['ice-cream-1', 'insulated-box']] as const) {
      const world = crateWorld(name, { ...typeOf(type), size: { ...typeOf(type).size } }, fills[name]!);
      const far = moves(world, 0.6);
      expect(far[Math.floor(far.length * 0.9)], name).toBeLessThan(0.02);
    }
  });
});

describe('saved crates', () => {
  it.each(Object.keys(fills))('%s has everything inside, below the rim, and lying on something', (name) => {
    const { mix, items } = fills[name]!;
    const type = typeOf(Object.values(PARCEL_SORTS).find(({ mixes }) => mixes?.includes(mix))!.type!);
    const { width, depth } = type.inside!;
    const rim = type.size.height - type.inside!.up;
    const on = items.map((item) => readItem(item).on);
    const wedged: string[] = [];
    crateWorld(name, type, fills[name]!).bodies.slice(1).forEach((body, i) => {
      const { low, high } = extentsOf(cornersOf(body, body));
      const floor = type.inside!.up;
      expect(Math.max(-low.x, high.x), body.name).toBeLessThan(width / 2 + 0.006);
      expect(Math.max(-low.y, high.y), body.name).toBeLessThan(depth / 2 + 0.006);
      expect(low.up, body.name).toBeGreaterThan(floor - 0.008);
      expect(high.up, body.name).toBeLessThan(floor + rim + 0.002);
      if (on[i]!.length === 0 && low.up > floor + 0.01) wedged.push(body.name);
    });
    // Now and then something is held between its neighbours, without resting on any of them.
    expect(wedged.length, wedged.join()).toBeLessThanOrEqual(1);
  });
});

describe('loadTruck', () => {
  const { width, depth, height } = typeOf('truck').inside!;

  it.each(saved.tidy!.map((load, i) => ({ load, seed: i + 1 })))('keeps tidy load $seed standing in MuJoCo', ({ load, seed }) => {
    const far = moves(worldOf(`tidy-${seed}`, load, fills), 2);
    expect(far.at(-1)).toBeLessThan(0.006);
  });

  it.each(['mixed', 'shifted', 'messy'])('saves %s loads after they have come to rest', (pattern) => {
    const far = moves(worldOf(pattern, saved[pattern]![0]!, fills), 1);
    expect(far[Math.floor(far.length * 0.9)]).toBeLessThan(0.02);
    expect(far.at(-1)).toBeLessThan(0.15);
  });

  it.each(Object.keys(saved))('has every parcel of the %s loads inside the truck', (pattern) => {
    for (const load of saved[pattern]!) {
      for (const body of worldOf(pattern, load, fills).bodies) {
        const { low, high } = extentsOf(cornersOf(body, body));
        expect(Math.max(-low.x, high.x), body.name).toBeLessThan(width / 2 + 0.021);
        expect(Math.max(-low.y, high.y), body.name).toBeLessThan(depth / 2 + 0.021);
        expect(low.up, body.name).toBeGreaterThan(-0.021);
        expect(high.up, body.name).toBeLessThan(height);
      }
    }
  });

  it('gives the same load every time, which is the one that is saved', () => {
    const first = loadTruck('tidy', 2, fills).load;
    expect(loadTruck('tidy', 2, fills).load).toEqual(first);
    expect(first.sorts).toEqual(saved.tidy![1]!.sorts);
    expect(first.parcels.length).toBe(saved.tidy![1]!.parcels.length);
    expect(() => loadTruck('upside-down', 1, fills)).toThrow('upside-down');
  });

  it('can make loads that are not saved, with all kinds of parcels', { timeout: 30_000 }, () => {
    const { load, world } = loadTruck('messy', 41, fills);
    expect(load.parcels.length).toBeGreaterThan(90);
    expect(world.bodies).toHaveLength(load.parcels.length);
    expect(new Set(load.sorts.map(({ sort }) => sortOf(sort).kind)).size).toBe(7);
  });

  it('writes files that MuJoCo can open again, with every parcel in them', () => {
    const world = worldOf('shifted-1', saved.shifted![0]!, fills);
    const text = toMujoco(world);
    expect(text.match(/<body /g)).toHaveLength(world.bodies.length);
    expect(text).not.toMatch(/NaN|undefined/);
    // The door is open, so that robots can get in.
    expect(text).not.toContain('truck-door');
  });
});
