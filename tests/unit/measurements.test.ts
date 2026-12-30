import { describe, expect, it } from 'vitest';
import { parcelOf, truckWalls } from '../../scripts/truck/load.ts';
import { type Barrier, type Body, Simulation, toMujoco, type World } from '../../scripts/truck/physics.ts';
import loads from '../../data/loads.json' with { type: 'json' };
import { UPRIGHT } from '../../src/layout/rotation.ts';
import { STORE_LAYOUT } from '../../src/layout/store-layout.ts';
import { LOAD_PATTERNS, PARCEL_SORTS, parcelsIn } from '../../src/parcels/parcels.ts';
import type { LoadList } from '../../src/parcels/types.ts';
import { packOf, productById, PRODUCTS } from '../../src/products/catalogue.ts';
import { gripBetween, GRIPS, SURFACES, WEIGHTS } from '../../src/products/measurements.ts';

const { fills } = loads as LoadList;
const surfaces = Object.keys(SURFACES);
/** Every sort of parcel that a truck brings, as it is loaded. */
const parcels = [...new Set(Object.values(LOAD_PATTERNS).flatMap((pattern) => Object.keys(parcelsIn(pattern))))].map((sort, i) => {
  const fill = Object.keys(fills).find((name) => PARCEL_SORTS[sort]!.mixes?.includes(fills[name]!.mix ?? ''));
  return { sort, body: parcelOf(sort, fill, 0, i, fills).body };
});

/** How far apart the boards are. */
const APART = 8;

/**
 * Puts each thing on a board of its own, raises one end of the boards by a
 * degree every second, and notes the angle at which each thing starts to slide.
 */
function tilt(pairs: { board: string; body: Body }[], grip?: World['grip']): number[] {
  const { sin, cos, PI } = Math;
  const barriers = pairs.map(({ board }, i): Barrier => ({ name: `board-${i}`, surface: board, x: i * APART - 3, y: -3, up: -0.1, width: 6, depth: 6, height: 0.1 }));
  const bodies = pairs.map(({ body }, i): Body => ({ ...body, name: `thing-${i}`, place: { x: i * APART, y: 0, up: 0.002 }, rotation: UPRIGHT }));
  const simulation = new Simulation({ name: 'tilt', bodies, barriers, step: 0.004, ...(grip && { grip }) }).run(1);
  const start = simulation.poses().map(({ place }) => place.x);
  const angles = pairs.map(() => NaN);
  for (let angle = 4; angle < 36 && angles.includes(NaN); angle += 0.25) {
    // Tilting the boards is the same as turning the direction of gravity.
    simulation.run(0.25, () => ({ x: sin((angle * PI) / 180), y: 0, up: -cos((angle * PI) / 180) }));
    simulation.poses().forEach(({ place }, i) => {
      if (Number.isNaN(angles[i]) && place.x - start[i]! > 0.002) angles[i] = angle;
    });
  }
  simulation.close();
  return angles;
}

const angleOf = (grip: number): number => (Math.atan(grip) * 180) / Math.PI;
const block = (surface: string): Body => ({
  ...{ name: surface, surface, weight: 5, place: { x: 0, y: 0, up: 0 }, rotation: UPRIGHT },
  shape: { kind: 'box', size: { width: 0.4, depth: 0.3, height: 0.1 } },
});

describe('the list of measurements', () => {
  it('says where every number comes from', () => {
    for (const [name, { basis, source, about }] of [...GRIPS.map((each) => [each.between.join(' on '), each] as const), ...Object.entries(WEIGHTS)]) {
      expect(['measured', 'published', 'estimate'], name).toContain(basis);
      expect(about.length, name).toBeGreaterThan(5);
      if (basis === 'published' || source) expect(source, name).toMatch(/^https:\/\//);
    }
  });

  it('has each pair once, with a grip that is possible', () => {
    const pairs = GRIPS.map(({ between }) => between.toSorted().join(' '));
    expect(new Set(pairs).size).toBe(pairs.length);
    for (const { between, grip } of GRIPS) {
      expect(between).toHaveLength(2);
      for (const surface of between) expect([...surfaces, 'anything']).toContain(surface);
      expect(grip).toBeGreaterThan(0);
      expect(grip).toBeLessThan(1.2);
    }
  });

  it('knows how well any two surfaces grip each other, in either order', () => {
    for (const one of surfaces) for (const other of surfaces) expect(gripBetween(one, other)).toEqual(gripBetween(other, one));
    for (const { between: [one, other], grip } of GRIPS) if (other !== 'anything') expect(gripBetween(other!, one!).grip).toBe(grip);
    expect(gripBetween('metal', 'rubber').grip).toBe(gripBetween('rubber', 'cardboard').grip);
    // Not in the list, so the slipperier of the two decides.
    expect(gripBetween('cardboard', 'film')).toMatchObject({ grip: gripBetween('film', 'film').grip, basis: 'estimate' });
    expect(() => gripBetween('cardboard', 'velvet')).toThrow('velvet');
  });

  it('has the surface of everything in the store', () => {
    for (const { handling } of Object.values(STORE_LAYOUT.types)) if (handling) expect(surfaces).toContain(handling.surface);
    for (const product of PRODUCTS) expect(surfaces, product.id).toContain(packOf(product).surface);
  });

  it('says how the weight of every parcel is known', () => {
    for (const { type, product } of Object.values(PARCEL_SORTS)) expect(Object.keys(WEIGHTS)).toContain(type ?? product);
    // Nothing weighs less than what is printed on it.
    for (const [id, litres] of [['water-1l-case', 12], ['water-500ml-case', 12], ['rice-25kg', 25], ['atta-10kg', 10], ['basmati-10kg', 10]] as const) {
      expect(productById(id).weight, id).toBeGreaterThan(litres);
    }
  });
});

describe('a board that is raised at one end', () => {
  it('lets every pair in the list slide at the angle that belongs to its grip', () => {
    const pairs = GRIPS.filter(({ between }) => !between.includes('anything')).flatMap(({ between: [one, other], grip }) =>
      [[one!, other!], [other!, one!]].map(([board, thing]) => ({ board: board!, body: block(thing!), grip })));
    tilt(pairs).forEach((angle, i) => {
      const { board, body, grip } = pairs[i]!;
      expect(Math.abs(angle - angleOf(grip)), `${body.surface} on ${board} at ${angle}`).toBeLessThan(1);
    });
  });

  it('lets real parcels slide at the same angle, on the floor of the truck and on each other', () => {
    const boards = ['wood', 'plastic', 'cardboard'];
    const pairs = parcels.flatMap(({ body }) => boards.map((board) => ({ board, body })));
    tilt(pairs).forEach((angle, i) => {
      const { board, body } = pairs[i]!;
      expect(Math.abs(angle - angleOf(gripBetween(board, body.surface).grip)), `${body.name} on ${board} at ${angle}`).toBeLessThan(1.2);
    });
  });

  it('agrees with a real test of cartons, which slid at 26 degrees', () => {
    // The same study gives their grip as 0.5.
    expect(Math.abs(tilt([{ board: 'cardboard', body: block('cardboard') }], () => 0.5)[0]! - 26)).toBeLessThan(1.5);
  });

  it('works with any other numbers too', () => {
    // Every pair has its own, so that a mix-up would show.
    const grip = (one: string, other: string): number => 0.15 + 0.01 * (surfaces.indexOf(one) + surfaces.indexOf(other)) + 0.05 * (Math.abs(surfaces.indexOf(one) - surfaces.indexOf(other)) % 3);
    const some = surfaces.slice(0, 6);
    const pairs = some.flatMap((board) => some.map((thing) => ({ board, body: block(thing) })));
    tilt(pairs, grip).forEach((angle, i) => {
      const { board, body } = pairs[i]!;
      expect(Math.abs(angle - angleOf(grip(board, body.surface))), `${body.surface} on ${board}`).toBeLessThan(1);
    });
  });
});

describe('the MuJoCo file', () => {
  const crates = parcels.filter(({ sort }) => sort === 'crate').map(({ body }) => body);
  const text = toMujoco({ name: 'all', bodies: parcels.map(({ body }) => body), barriers: truckWalls(false), step: 0.004 });

  it('has the parts of crates only once, because they have the most', () => {
    const alone = toMujoco({ name: 'one', bodies: crates, barriers: [], step: 0.004 });
    const parts = (all: string, name: string): number => all.split(`<body name="${name}"`)[1]!.split('</body>')[0]!.match(/<geom /g)!.length;
    expect(parts(text, crates[0]!.name)).toBe(parts(alone, crates[0]!.name));
  });

  it('gives extra copies no weight, and hides them', () => {
    const copies = text.split('\n').filter((line) => line.includes('contype="0"'));
    expect(copies.length).toBeGreaterThan(10);
    for (const line of copies) expect(line).toContain('group="3"');
    for (const line of copies.filter((each) => each.includes('type="mesh"'))) expect(line).toContain('mass="0"');
  });
});
