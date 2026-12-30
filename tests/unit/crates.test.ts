import { describe, expect, it } from 'vitest';
import { bodyOf, typeOf } from '../../scripts/truck/fill.ts';
import { worldOf } from '../../scripts/truck/load.ts';
import { pack, type Piece, type Way } from '../../scripts/truck/packing.ts';
import { type Barrier, type Body, type Pose, Simulation } from '../../scripts/truck/physics.ts';
import { type Crate, crateParts, extentsOf, openShape } from '../../scripts/truck/shapes.ts';
import loads from '../../data/loads.json' with { type: 'json' };
import { boxContains, boxesOverlap, expandRect } from '../../src/layout/geometry.ts';
import { turnedBy, UPRIGHT } from '../../src/layout/rotation.ts';
import { STORE_LAYOUT } from '../../src/layout/store-layout.ts';
import type { Box, ObjectType, Position } from '../../src/layout/types.ts';
import type { LoadList } from '../../src/parcels/types.ts';
import { productById } from '../../src/products/catalogue.ts';
import { equipmentGrasps } from '../../src/products/handling.ts';
import { createEquipmentModel } from '../../src/world/equipment-models.ts';

const { fills, loads: saved } = loads as LoadList;
const names = ['crate', 'reject-crate', 'milk-crate'];
const crateOf = (name: string, full: boolean): Crate => {
  const type = typeOf(name);
  return openShape(type, full ? type.size.height - 0.014 : 0);
};

/** The holes in the walls of a crate, as wide as the walls are thick. */
function holesIn({ size: { width, depth }, inside, handles }: ObjectType): Box[] {
  const { long, up, height, ends } = handles!;
  const wall = inside!.x;
  return [
    ...[-width / 2, width / 2 - wall].map((x) => ({ x, y: -long / 2, up, width: wall, depth: long, height })),
    ...(ends ? [-depth / 2, depth / 2 - wall].map((y) => ({ x: -long / 2, y, up, width: long, depth: wall, height })) : []),
  ];
}

/** The box around every triangle that is drawn. */
function drawnParts(name: string, detailed: boolean): Box[] {
  const model = createEquipmentModel(name, typeOf(name), detailed);
  const { position } = model.index ? model.toNonIndexed().attributes : model.attributes;
  return Array.from({ length: position!.count / 3 }, (_, i) => {
    const corners = [0, 1, 2].map((j): Position => ({ x: position!.getX(i * 3 + j), y: position!.getZ(i * 3 + j), up: position!.getY(i * 3 + j) }));
    const { low, high } = extentsOf(corners);
    return { ...low, width: high.x - low.x, depth: high.y - low.y, height: high.up - low.up };
  });
}

/** Leaves out a hair on every side, so that things may touch. */
const within = (box: Box, by = 0.0005): Box => ({ ...expandRect(box, -by), up: box.up + by, height: box.height - 2 * by });

describe.each(names)('the shape of a %s', (name) => {
  const type = typeOf(name);
  const { size, inside, stacks, handles } = type;

  it('has the same holes for hands in the physics as in the picture', () => {
    for (const hole of holesIn(type)) {
      for (const full of [false, true]) expect(crateParts(crateOf(name, full)).filter((part) => boxesOverlap(part, within(hole))), `${full}`).toEqual([]);
      for (const detailed of [false, true]) expect(drawnParts(name, detailed).filter((part) => boxesOverlap(part, within(hole))), `${detailed}`).toEqual([]);
    }
    // Between the holes and the edges, it is closed.
    const side = { x: -size.width / 2, y: -size.depth / 2, up: handles!.up, width: inside!.x, depth: size.depth, height: handles!.height };
    expect(crateParts(crateOf(name, false)).some((part) => boxesOverlap(part, side))).toBe(true);
  });

  it('is as large as the picture, with its foot narrower than the rim', () => {
    const inset = inside!.x + stacks!.play;
    const foot = { x: inset - size.width / 2, y: inset - size.depth / 2, up: 0, width: size.width - 2 * inset, depth: size.depth - 2 * inset, height: size.height };
    const whole = { x: -size.width / 2, y: -size.depth / 2, up: 0, ...size };
    const views = { empty: crateParts(crateOf(name, false)), full: crateParts(crateOf(name, true)), drawn: drawnParts(name, true), simple: drawnParts(name, false) };
    for (const [view, parts] of Object.entries(views)) {
      const { low, high } = extentsOf(parts.flatMap(({ x, y, up, width, depth, height }) => [{ x, y, up }, { x: x + width, y: y + depth, up: up + height }]));
      expect([low.x, low.y, low.up, high.x, high.y, high.up], view).toEqual([whole.x, whole.y, 0, -whole.x, -whole.y, size.height].map((value) => expect.closeTo(value, 4)));
      const reachesDown = parts.filter(({ up }) => up < stacks!.into - 0.0005);
      expect(reachesDown.length, view).toBeGreaterThan(0);
      expect(reachesDown.filter((part) => !boxContains({ ...foot, x: foot.x - 1e-5, y: foot.y - 1e-5, up: -1e-5, width: foot.width + 2e-5, depth: foot.depth + 2e-5 }, part)), view).toEqual([]);
    }
  });

  it('is held by its handles', () => {
    const [first] = equipmentGrasps({ type: name, size, handling: type.handling! } as never);
    expect(first).toMatchObject({ way: 'two hands', on: 'handles', opening: size.width });
    expect(first!.point.up).toBeGreaterThan(handles!.up);
    expect(first!.point.up).toBeLessThan(handles!.up + handles!.height);
  });
});

describe.each(['crate', 'milk-crate'])('a %s in the simulation', (name) => {
  const type = typeOf(name);
  const { size, handling, handles, stacks } = type;
  const high = size.height - stacks!.into;
  const body = (id: string, place: Partial<Position>, full = true): Body => ({
    ...{ name: id, shape: crateOf(name, full), weight: 12, balance: size.height * 0.45, surface: handling!.surface },
    ...{ place: { x: 0, y: 0, up: 0, ...place }, rotation: UPRIGHT },
  });
  const barrier = (id: string, box: Box, surface = 'metal'): Barrier => ({ name: id, surface, ...box });
  const floor = barrier('floor', { x: -3, y: -3, up: -0.1, width: 6, depth: 6, height: 0.1 });
  /** Blocks around the foot of a stack, so that only what is above them can move. */
  const held = [-1, 1].flatMap((side) => [
    barrier(`side-${side}`, { x: side * (size.width / 2 + 0.05) - 0.05, y: -1, up: 0, width: 0.1, depth: 2, height: 0.1 }),
    barrier(`end-${side}`, { x: -1, y: side * (size.depth / 2 + 0.05) - 0.05, up: 0, width: 2, depth: 0.1, height: 0.1 }),
  ]);
  /** Where things are when they rest, and after a pull. */
  const after = (bodies: Body[], barriers: Barrier[], seconds: number, pull: (time: number) => Position): { before: Pose[]; after: Pose[]; on: number[][] } => {
    const simulation = new Simulation({ name, bodies, barriers, step: 0.004 }).run(1);
    const [before, on] = [simulation.poses(), simulation.supports()];
    const poses = simulation.run(seconds, pull).poses();
    simulation.close();
    return { before, after: poses, on };
  };
  const pulled = (strength: number, direction: number) => () => ({ x: strength * Math.cos(direction), y: strength * Math.sin(direction), up: -1 });
  const slid = ({ before, after: poses }: { before: Pose[]; after: Pose[] }): number =>
    Math.hypot(poses.at(-1)!.place.x - before.at(-1)!.place.x, poses.at(-1)!.place.y - before.at(-1)!.place.y);

  it('stands in the rim of the one below, and can not be pulled off it', () => {
    for (const direction of [0, Math.PI / 4, Math.PI / 2]) {
      const stack = after([body('low', {}), body('high', { up: high + 0.002 })], [floor, ...held], 2, pulled(1, direction));
      expect(stack.before[1]!.place.up).toBeCloseTo(high, 3);
      expect(stack.on).toEqual([[], [0]]);
      // It weighs as much as it is pulled, and moves no further than the space around its foot.
      expect(slid(stack), `${direction}`).toBeLessThan(2 * stacks!.play * Math.SQRT2);
      expect(stack.after[1]!.place.up, `${direction}`).toBeCloseTo(high, 2);
    }
  });

  it('slides off once it is lifted out of the rim, because only that held it', () => {
    // Turned by a tenth of a circle, its foot stands on the rim.
    const lifted = { ...body('high', { up: size.height + 0.002 }), rotation: turnedBy(UPRIGHT, Math.PI / 5) };
    const stack = after([body('low', {}), lifted], [floor, ...held], 0.6, pulled(0.6, 0));
    expect(stack.before[1]!.place.up).toBeCloseTo(size.height, 2);
    expect(slid(stack)).toBeGreaterThan(0.1);
  });

  /** A hook that is in a handle from the side, just below the rim, with a lip that is turned up behind it. It has a rubber coat, because crates slide along smooth metal. */
  const hook = (side: number, up: number): Barrier[] => {
    const [behind, thick] = [size.width / 2 - type.inside!.x - 0.003, 0.012];
    const bar = (id: string, from: number, to: number, low: number, tall: number): Barrier =>
      barrier(`${id}-${side}`, { x: Math.min(side * from, side * to), y: -0.04, up: up + low, width: Math.abs(to - from), depth: 0.08, height: tall }, 'rubber');
    const low = handles!.up + handles!.height - thick - 0.001;
    return [bar('bar', behind - 0.005, size.width / 2 + 0.1, low, thick), bar('lip', behind - 0.005, behind, low, thick + 0.008)];
  };
  const touching = (hooks: Barrier[], up: number): Box[] =>
    crateParts(crateOf(name, true)).filter((part) => hooks.some((each) => boxesOverlap({ ...part, up: part.up + up }, each)));

  it('hangs from two hooks through its handles, even when it is shaken', () => {
    const hooks = [-1, 1].flatMap((side) => hook(side, 0.5));
    // They fit into the holes of a full crate without touching anything.
    expect(touching(hooks, 0.5)).toEqual([]);
    const hung = after([body('hung', { up: 0.5 })], [floor, ...hooks], 3, (time) => ({ x: 0.5 * Math.sin(6 * time), y: 0.3 * Math.sin(5 * time), up: -1 }));
    for (const { place } of [...hung.before, ...hung.after]) {
      expect(place.up).toBeGreaterThan(0.49);
      expect(Math.hypot(place.x, place.y)).toBeLessThan(0.02);
    }
  });

  it('can be pulled along by one handle', () => {
    // The hook stands still and the crate is pulled away from it, which comes to the same.
    expect(touching(hook(-1, 0), 0)).toEqual([]);
    expect(slid(after([body('free', {})], [floor], 1, pulled(0.6, 0)))).toBeGreaterThan(0.5);
    expect(slid(after([body('hooked', {})], [floor, ...hook(-1, 0)], 1, pulled(0.6, 0)))).toBeLessThan(0.02);
  });
});

describe('an open crate', () => {
  it('keeps what is in it when it is carried by its handles and shaken a little', () => {
    const type = typeOf('crate');
    const product = productById('glucose-biscuits');
    const lift = type.inside!.up;
    const crate: Body = { name: 'crate', shape: openShape(type, 0), weight: 2.5, surface: 'plastic', place: { x: 0, y: 0, up: 0 }, rotation: UPRIGHT };
    const packs = Array.from({ length: 4 }, (_, i): Body => ({ ...bodyOf(product, 0, `pack-${i}`), place: { x: (i % 2) * 0.16 - 0.08, y: Math.floor(i / 2) * 0.26 - 0.13, up: lift + 0.002 } }));
    const floor = { name: 'floor', surface: 'rubber', x: -3, y: -3, up: -0.1, width: 6, depth: 6, height: 0.1 };
    const simulation = new Simulation({ name: 'open', bodies: [crate, ...packs], barriers: [floor], step: 0.002 });
    const [own, ...inIt] = simulation.run(2, (time) => ({ x: 0.25 * Math.sin(8 * time), y: 0.25 * Math.sin(7 * time), up: -1 })).poses();
    simulation.close();
    for (const { place } of inIt) {
      expect(Math.abs(place.x - own!.place.x)).toBeLessThan(type.inside!.width / 2);
      expect(Math.abs(place.y - own!.place.y)).toBeLessThan(type.inside!.depth / 2);
      expect(place.up).toBeGreaterThan(lift - 0.003);
    }
  });
});

describe('packing crates', () => {
  const space: Box = { x: 0, y: 0, up: 0, width: 0.82, depth: 0.62, height: 2 };
  const way: Way = { gap: 0.01, top: 2, support: 0.7, careful: true, score: ({ x, up }) => up + x };
  const foot = { type: 'crate', into: 0.01, inset: 0.0225 };
  const crate = (id: string, more: Partial<Piece> = {}): Piece => ({ id, size: { width: 0.4, depth: 0.6, height: 0.3 }, weight: 10, carries: 35, rim: 0.02, foot, ...more });
  const heights = (pieces: Piece[], more: Partial<Way> = {}, room = { ...space, width: 0.42 }): number[] =>
    pack(pieces, room, { ...way, ...more }).map(({ box }) => Number(box.up.toFixed(4)));

  it('puts each crate into the rim of the one below, and counts what it carries', () => {
    const crates = Array.from({ length: 6 }, (_, i) => crate(`${i}`));
    // The lowest one can carry three more.
    expect(heights(crates)).toEqual([0, 0.29, 0.58, 0.87]);
    expect(heights([crate('low'), crate('other', { foot: { ...foot, type: 'reject-crate' } })])).toEqual([0]);
  });

  it('leaves crates on top of each other when nobody is careful', () => {
    expect(heights(Array.from({ length: 3 }, (_, i) => crate(`${i}`)), { careful: false })).toEqual([0, 0.3, 0.6]);
  });

  it('puts a carton of the same size on top of the rim', () => {
    const { foot: _, rim: __, ...carton } = crate('carton');
    expect(heights([crate('low'), carton])).toEqual([0, 0.3]);
  });
});

describe('stacks of crates', () => {
  it('stand in each other in every tidy truck', () => {
    const { size, stacks } = typeOf('crate');
    const step = size.height - stacks!.into;
    for (const load of saved.tidy!) {
      const { bodies } = worldOf('tidy', load, fills);
      const layers = bodies.map(({ place }) => place.up / step);
      expect(Math.max(...layers.map((layer) => Math.abs(layer - Math.round(layer))))).toBeLessThan(0.02);
      expect(Math.round(Math.max(...layers))).toBe(5);
    }
  });

  it('stand in each other everywhere in the store, or on top when they are turned', () => {
    const crates = STORE_LAYOUT.zones.flatMap(({ objects = [] }) => objects.filter(({ type }) => STORE_LAYOUT.types[type]!.stacks));
    const pairs = crates.flatMap((high) => {
      const below = crates.filter((low) => low.x === high.x && low.y === high.y && low.type === high.type && (low.up ?? 0) < (high.up ?? 0));
      const next = below.toSorted((a, b) => (b.up ?? 0) - (a.up ?? 0))[0];
      return next ? [{ high, next }] : [];
    });
    expect(pairs.length).toBeGreaterThan(30);
    for (const { high, next } of pairs) {
      const { size, stacks } = STORE_LAYOUT.types[high.type]!;
      expect((high.up ?? 0) - (next.up ?? 0), high.id).toBeCloseTo(size.height - (high.turn ? 0 : stacks!.into), 4);
    }
  });
});
