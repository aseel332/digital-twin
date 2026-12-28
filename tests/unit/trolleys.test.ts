import { describe, expect, it } from 'vitest';
import { anyParcel, worldOf } from '../../scripts/truck/load.ts';
import { cornersOf } from '../../scripts/truck/physics.ts';
import { extentsOf } from '../../scripts/truck/shapes.ts';
import { isOnTrolley, loadTrolley, stack, staysOn, trolleyParts } from '../../scripts/truck/trolley.ts';
import loads from '../../data/loads.json' with { type: 'json' };
import { expandRect, rectContains } from '../../src/layout/geometry.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { parcelsOn } from '../../src/parcels/loads.ts';
import { containerFor, LOAD_PATTERNS, MIXES, PARCEL_KINDS, PARCEL_SORTS, parcelsIn, patternOf, sortOf, TROLLEY_PATTERNS } from '../../src/parcels/parcels.ts';
import { readItem } from '../../src/parcels/saved.ts';
import type { LoadList, Parcel } from '../../src/parcels/types.ts';
import { seededRandom } from '../../src/random.ts';
import { detailsOf } from '../../src/ui/details.ts';

const { fills, loads: saved } = loads as LoadList;
const { types } = layout;
const trolley = types['platform-trolley']!;
const patterns = Object.keys(TROLLEY_PATTERNS);
const every = patterns.flatMap((pattern) => saved[pattern]!.map((load, i) => ({ pattern, seed: i + 1, load })));

describe('a platform trolley', () => {
  it.each(Object.keys(PARCEL_SORTS))('can carry a %s at its real size, and keeps it on when it is pushed', (sort) => {
    const random = seededRandom(sort);
    const done = stack(sort, [anyParcel(sort, 0, random, fills)], random);
    expect(done).toBeDefined();
    expect(done!.world.bodies.filter(isOnTrolley)).toHaveLength(1);
    expect(done!.world.bodies[0]!.weight).toBeLessThanOrEqual(trolley.handling!.carries);
  });

  it('is tried with every kind of parcel', () => {
    expect(new Set(Object.values(PARCEL_SORTS).map(({ kind }) => kind))).toEqual(new Set(Object.keys(PARCEL_KINDS)));
  });

  it('refuses a load that is too high or too wide for it', () => {
    const random = seededRandom('too much');
    const crates = Array.from({ length: 8 }, (_, i) => anyParcel('crate', i, random, fills));
    expect(stack('crates', crates, random)).toBeUndefined();
  });
});

describe('saved trolley loads', () => {
  it.each(every)('$pattern $seed has all its parcels, below the handle, and stays on when it is pushed', ({ pattern, load }) => {
    const wanted = Object.values(parcelsIn(patternOf(pattern))).reduce((sum, count) => sum + count, 0);
    expect(load.parcels).toHaveLength(wanted);
    const world = worldOf(pattern, load, fills, trolleyParts());
    expect(world.bodies.reduce((sum, { weight }) => sum + weight, 0)).toBeLessThan(trolley.handling!.carries);
    for (const body of world.bodies) {
      expect(isOnTrolley(body), body.name).toBe(true);
      expect(trolley.inside!.up + extentsOf(cornersOf(body, body)).high.up, body.name).toBeLessThan(trolley.size.height);
    }
    expect(staysOn(world)).toBe(true);
  });

  it('are the same every time, and are the ones that are saved', () => {
    for (const pattern of patterns) {
      const { load } = loadTrolley(pattern, 2, fills);
      expect(loadTrolley(pattern, 2, fills).load, pattern).toEqual(load);
      expect(load.sorts, pattern).toEqual(saved[pattern]![1]!.sorts);
      expect(load.parcels.length, pattern).toBe(saved[pattern]![1]!.parcels.length);
    }
    expect(() => loadTrolley('upside-down', 1, fills)).toThrow('upside-down');
  });

  it('are not offered for trucks, and carry more than one kind of parcel', () => {
    expect(patterns.filter((name) => name in LOAD_PATTERNS)).toEqual([]);
    for (const pattern of patterns) {
      expect(new Set(Object.keys(parcelsIn(patternOf(pattern))).map((sort) => sortOf(sort).kind)).size, pattern).toBeGreaterThan(1);
    }
  });
});

describe('trolleys in the store', () => {
  const scene = openScene(layout, 'store', { pattern: 'mixed', seed: 1 })!;
  const parcelsOf = ({ equipment, sacks }: typeof scene): Parcel[] => [...sacks, ...equipment.flatMap(({ parcel }) => parcel ?? [])];
  const onTrolleys = parcelsOf(scene).filter((parcel) => parcel.trolley);

  it('stand in the receiving area with their loads, and one is empty', () => {
    const area = layout.zones.find(({ id }) => id === 'receiving')!;
    const trolleys = scene.equipment.filter(({ type }) => type === 'platform-trolley');
    expect(trolleys.map(({ id }) => id)).toEqual(['trolley-1', 'trolley-2', 'trolley-3']);
    for (const { id, x, y } of trolleys) {
      expect(rectContains(area, x, y), id).toBe(true);
      const own = onTrolleys.filter((parcel) => parcel.trolley === id);
      expect(own.length > 0, id).toBe(id !== 'trolley-3');
      for (const { place, ...parcel } of own) {
        expect(parcel.id.startsWith(`${id}-`), parcel.id).toBe(true);
        expect(rectContains(expandRect({ x: x - 0.305, y: y - 0.455, width: 0.61, depth: 0.91 }, 0.05), place.x, place.y), parcel.id).toBe(true);
      }
    }
    // Trolleys are pushed by hand, so they are not trucks.
    expect(scene.trucks.map(({ id }) => id)).toEqual(['truck']);
  });

  it('keep their own kind of load when the truck gets another', () => {
    const sorts = (parcels: Parcel[]) => parcels.map(({ sort }) => sort).toSorted();
    const tidy = parcelsOf(openScene(layout, 'store', { pattern: 'tidy', seed: 2 })!);
    expect(sorts(tidy.filter((parcel) => parcel.trolley))).toEqual(sorts(onTrolleys));
    expect(new Set(sorts(tidy.filter((parcel) => !parcel.trolley)))).toEqual(new Set(['crate']));
  });

  it('say what rests on them, and what has to be moved first', () => {
    const facts = (parcel: Parcel) => Object.fromEntries(detailsOf(scene.equipment.find(({ id }) => id === parcel.id)!).facts);
    const boxes = onTrolleys.filter(({ id }) => scene.equipment.some((item) => item.id === id));
    expect(boxes.some(({ on }) => on.length === 0)).toBe(true);
    for (const parcel of boxes) {
      const about = facts(parcel);
      if (parcel.on.length === 0) expect(about['Rests on']).toBe('The trolley');
      for (const id of parcel.under) expect(about['On top of it']).toContain(id);
    }
  });

  it('open by themselves with their load, and so does every parcel on them', () => {
    const own = openScene(layout, 'trolley-1')!;
    expect(own.equipment[0]).toMatchObject({ id: 'trolley-1', up: 0 });
    expect(parcelsOf(own)).toHaveLength(onTrolleys.filter(({ trolley: on }) => on === 'trolley-1').length);
    for (const { id } of onTrolleys) expect(parcelsOf(openScene(layout, id)!).map((parcel) => parcel.id), id).toEqual([id]);
  });

  it('show what is in every open crate, because people can walk around them', () => {
    const floor = { x: 0, y: 0, up: 0, width: 0.61, depth: 0.86, height: 1 };
    expect(parcelsOn(floor, 'cold', 1, types, 'cart').every(({ exposed, id }) => exposed && id.startsWith('cart-'))).toBe(true);
    expect(parcelsOn(floor, 'cold', 1, types).some(({ id }) => id.startsWith('cart-'))).toBe(false);
  });
});

describe('rejected goods', () => {
  /** The share of things in a crate that lie at an odd angle, not on any of their sides. */
  const crooked = (name: string): number => {
    const { items } = fills[name]!;
    const odd = items.filter((item) => {
      const { x, y, up, w } = readItem(item).rotation;
      const upwards = [2 * (x * up - w * y), 2 * (y * up + w * x), 1 - 2 * (x * x + y * y)].map(Math.abs);
      return Math.max(...upwards) < Math.cos(Math.PI / 12);
    });
    return odd.length / items.length;
  };

  it('have crates of their own, which no truck brings', () => {
    expect(containerFor('rejects')).toBe('reject-crate');
    expect(Object.values(PARCEL_SORTS).filter(({ type, mixes }) => type === 'reject-crate' || mixes?.includes('rejects'))).toEqual([]);
    for (const mix of Object.keys(MIXES)) expect(types[containerFor(mix)]!.inside, mix).toBeDefined();
    expect(() => containerFor('furniture')).toThrow('furniture');
  });

  it('are thrown in, while everything else is packed', () => {
    for (const name of ['rejects-1', 'rejects-2', 'rejects-3', 'rejects-4']) expect(crooked(name), name).toBeGreaterThan(0.4);
    for (const name of ['drinks-1', 'breakfast-1', 'cleaning-1', 'ice-cream-1']) expect(crooked(name), name).toBeLessThan(0.1);
  });
});
