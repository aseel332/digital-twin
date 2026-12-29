import { describe, expect, it } from 'vitest';
import loads from '../../data/loads.json' with { type: 'json' };
import { boxContains, expandRect } from '../../src/layout/geometry.ts';
import { openScene, type OpenScene } from '../../src/layout/open-scene.ts';
import { UPRIGHT } from '../../src/layout/rotation.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { boundsOf, deliveredUnits, fillOf, parcelsOn, wholeOf } from '../../src/parcels/loads.ts';
import { containerFor, LOAD_PATTERNS, MIXES, mixOf, PARCEL_KINDS, PARCEL_SORTS, parcelsIn, patternOf, sortOf, truckLoadCalled } from '../../src/parcels/parcels.ts';
import { readItem, writeItem } from '../../src/parcels/saved.ts';
import type { LoadList, Parcel } from '../../src/parcels/types.ts';
import { packOf, productById, PRODUCTS } from '../../src/products/catalogue.ts';
import { fillCartons } from '../../src/products/stock.ts';
import { containerAround, detailsOf } from '../../src/ui/details.ts';

const { fills, loads: saved } = loads as LoadList;
const { types } = layout;
const floor = types.truck!.inside!;
const patterns = Object.keys(LOAD_PATTERNS);
const every = patterns.flatMap((pattern) => saved[pattern]!.map((_, i) => ({ pattern, seed: i + 1, parcels: parcelsOn(floor, pattern, i + 1, types) })));
const inTruck = (scene: OpenScene): Parcel[] => [...scene.sacks, ...scene.equipment.flatMap(({ parcel }) => parcel ?? [])];

describe('the list of parcels', () => {
  it('has every kind, and only uses types, products and mixes that exist', () => {
    expect(new Set(Object.values(PARCEL_SORTS).map(({ kind }) => kind))).toEqual(new Set(Object.keys(PARCEL_KINDS)));
    for (const [name, { type, product, mixes = [], holds }] of Object.entries(PARCEL_SORTS)) {
      expect([type, product].filter(Boolean), name).toHaveLength(1);
      if (type) expect(types[type]?.handling, name).toBeDefined();
      if (product) expect(productById(product), name).toBeDefined();
      if (holds) expect(productById(holds.product), name).toBeDefined();
      for (const mix of mixes) expect(mixOf(mix).categories.length, mix).toBeGreaterThan(0);
    }
    const categories = new Set(PRODUCTS.map(({ category }) => category));
    for (const [name, mix] of Object.entries(MIXES)) expect(mix.categories.filter((each) => !categories.has(each)), name).toEqual([]);
  });

  it('has four loads, of which three carry every kind of parcel', () => {
    expect(patterns).toEqual(['tidy', 'mixed', 'shifted', 'messy']);
    for (const pattern of patterns) {
      const kinds = new Set(Object.keys(parcelsIn(patternOf(pattern))).map((sort) => sortOf(sort).kind));
      expect(kinds.size, pattern).toBe(pattern === 'tidy' ? 1 : 7);
    }
    expect(() => sortOf('piano')).toThrow('piano');
    expect(() => patternOf('upside-down')).toThrow('upside-down');
    expect(truckLoadCalled('tidy')).toBe('tidy');
    // Not for trucks, or not a load at all. Every object has a constructor.
    for (const name of ['dry', 'upside-down', 'constructor', '', null]) expect(truckLoadCalled(name)).toBeUndefined();
  });

  it('can open every closed carton, with room for what it holds', () => {
    for (const [name, { type, holds }] of Object.entries(PARCEL_SORTS)) {
      if (!holds) continue;
      const { inside } = types[types[type!]!.opens!]!;
      const open = { id: name, holds, inside, type: type! } as never;
      expect(fillCartons(PRODUCTS, [open]), name).toHaveLength(holds.count);
      // Two people can lift the heaviest one, which is full of tins.
      expect(types[type!]!.handling!.weight + holds.count * productById(holds.product).weight, name).toBeLessThan(30);
    }
  });
});

describe('saved items', () => {
  it('come back the same, apart from rounding', () => {
    const item = { index: 3, look: 1.05, place: { x: 0.12345, y: -1.5, up: 0.3 }, rotation: { x: 0.1, y: 0.2, up: 0.3, w: Math.sqrt(0.86) }, on: [1, 4] };
    const back = readItem(writeItem(item));
    expect(back).toMatchObject({ index: 3, look: 1.05, on: [1, 4] });
    expect(back.place.x).toBeCloseTo(0.12345, 3);
    expect(Math.hypot(...Object.values(back.rotation))).toBeCloseTo(1, 10);
    expect(back.rotation.w).toBeCloseTo(item.rotation.w, 3);
  });
});

describe('packed crates', () => {
  // Orders have tests of their own.
  it.each(Object.keys(fills).filter((name) => fills[name]!.mix))('%s has a mix of products that a person can lift', (name) => {
    const { mix, products, items } = fillOf(name);
    const container = containerFor(mix!);
    const type = types[container]!;
    const units = deliveredUnits({ equipment: [{ id: 'crate', type: type.opens ?? container, fill: name, x: 0, y: 0, up: 0, turn: 0 } as never], sacks: [] }, types);
    expect(units).toHaveLength(items.length);
    expect(units.length).toBeGreaterThan(4);
    expect(new Set(units.map(({ product }) => product.id))).toEqual(new Set(products));
    for (const { product } of units) expect(mixOf(mix!).categories).toContain(product.category);

    const { weight } = wholeOf({ type: container, size: type.size, handling: type.handling!, fill: name } as never);
    expect(weight).toBeGreaterThan(3);
    expect(weight).toBeLessThan(19);
    // The origin of everything is inside the crate. The true shapes are checked where the crates are packed.
    for (const { id, x, y, up } of units) {
      expect(Math.abs(x), id).toBeLessThan(type.inside!.width / 2 + 0.004);
      expect(Math.abs(y), id).toBeLessThan(type.inside!.depth / 2 + 0.004);
      expect(up, id).toBeGreaterThan(type.inside!.up - 0.004);
      expect(up, id).toBeLessThan(type.inside!.up + type.inside!.height);
    }
  });
});

describe('loaded trucks', () => {
  it.each(every)('$pattern $seed is a full load that fits in the truck', ({ pattern, parcels }) => {
    expect(parcels.length).toBeGreaterThanOrEqual(pattern === 'tidy' ? 105 : 95);
    expect(parcels.length).toBeLessThanOrEqual(130);
    expect(new Set(parcels.map(({ id }) => id)).size).toBe(parcels.length);
    if (pattern !== 'tidy') expect(new Set(parcels.map(({ kind }) => kind)).size).toBe(7);
    // Things with rounded corners take up less than their box when they are tilted.
    const room = { ...expandRect(floor, 0.015), up: floor.up - 0.015, height: floor.height + 0.03 };
    const square = parcels.filter(({ kind }) => ['crate', 'milk-crate', 'carton', 'insulated'].includes(kind));
    expect(square.filter((parcel) => !boxContains(room, boundsOf(parcel, types))).map(({ id }) => id)).toEqual([]);
  });

  it('say which parcels rest on which, both ways round', () => {
    for (const { pattern, seed, parcels } of every) {
      const byId = new Map(parcels.map((parcel) => [parcel.id, parcel]));
      for (const { id, on, under, place } of parcels) {
        for (const below of on) expect(byId.get(below)!.under, `${pattern} ${seed} ${id}`).toContain(id);
        for (const above of under) expect(byId.get(above)!.on, `${pattern} ${seed} ${id}`).toContain(id);
        // Whatever rests on nothing stands on the floor, or leans on a neighbour or a wall.
        if (on.length === 0 && pattern === 'tidy') expect(place.up, id).toBeCloseTo(floor.up, 2);
      }
      expect(parcels.some(({ under }) => under.length === 0)).toBe(true);
    }
  });

  it('differ in the ways that they should', () => {
    const lean = ({ rotation: { x, y } }: Parcel) => 1 - 2 * (x * x + y * y);
    const tipped = (pattern: string) => {
      const all = every.filter((load) => load.pattern === pattern).flatMap(({ parcels }) => parcels);
      return all.filter((parcel) => lean(parcel) < Math.cos(Math.PI / 18)).length / all.length;
    };
    expect(tipped('tidy')).toBe(0);
    expect(tipped('mixed')).toBeLessThan(0.15);
    expect(tipped('shifted')).toBeGreaterThan(tipped('mixed') * 1.5);

    // In a careful load, sacks are at the bottom. In a badly packed one, they lie on whatever was there.
    const onLighter = (pattern: string) => every.filter((load) => load.pattern === pattern).reduce((sum, { parcels }) => {
      const byId = new Map(parcels.map((parcel) => [parcel.id, parcel]));
      return sum + parcels.filter(({ kind, on }) => kind === 'sack' && on.some((id) => ['carton', 'insulated', 'milk-crate', 'odd'].includes(byId.get(id)!.kind))).length;
    }, 0);
    expect(onLighter('messy')).toBeGreaterThan(onLighter('mixed') * 1.5);
  });

  it('start again after the last saved one', () => {
    const count = saved.mixed!.length;
    expect(count).toBeGreaterThan(3);
    expect(parcelsOn(floor, 'mixed', count + 1, types)).toEqual(parcelsOn(floor, 'mixed', 1, types));
    expect(parcelsOn(floor, 'mixed', 2, types)).not.toEqual(parcelsOn(floor, 'mixed', 1, types));
    expect(() => parcelsOn(floor, 'upside-down', 1, types)).toThrow('upside-down');
  });

  it('show what is in the crates at the door and on top, and leave out the rest', () => {
    const { parcels } = every.find(({ pattern }) => pattern === 'tidy')!;
    const door = Math.max(...parcels.map(({ place }) => place.x));
    for (const { exposed, place, under, id } of parcels) {
      if (place.x > door - 0.1 || under.length === 0) expect(exposed, id).toBe(true);
    }
    expect(parcels.filter(({ exposed }) => exposed).length).toBeLessThan(parcels.length / 2);
  });
});

describe('a parcel by itself', () => {
  const load = { pattern: 'messy', seed: 2 };
  const truck = openScene(layout, 'truck', load)!;
  const parcels = inTruck(truck);

  it('stands straight on the floor, however it lay in the truck', () => {
    for (const { id, sort, kind } of parcels) {
      const scene = openScene(layout, id, load)!;
      const [own] = inTruck(scene) as [Parcel];
      expect(inTruck(scene), id).toHaveLength(1);
      expect(own.rotation, id).toEqual(UPRIGHT);
      expect(boundsOf(own, types).up, id).toBeCloseTo(0);
      const [first] = scene.blocks as [(typeof scene.blocks)[number]];
      expect([first.x, first.y], id).toEqual([expect.closeTo(0), expect.closeTo(0)]);
      const units = [...deliveredUnits(scene, types), ...fillCartons(PRODUCTS, scene.equipment)];
      // Everything but the odd shapes has products in it, or is one.
      expect(units.length > 0, `${id} (${sort})`).toBe(kind !== 'odd');
    }
  });

  it('has its lid off, so that people can look in', () => {
    const openTypes = parcels.flatMap(({ id }) => openScene(layout, id, load)!.equipment.map(({ type }) => type));
    expect(new Set(openTypes)).toEqual(new Set([
      'crate', 'milk-crate', 'open-carton', 'open-small-carton', 'open-insulated-box', 'broom-bundle', 'mop-bundle', 'bucket-stack',
    ]));
    // In the truck they are still closed.
    expect(truck.equipment.some(({ type }) => type.startsWith('open-'))).toBe(false);
  });

  it('is described with where it was, what is in it, and what has to be moved first', () => {
    const facts = (item: Parameters<typeof detailsOf>[0]) => Object.fromEntries(detailsOf(item).facts);
    const crate = truck.equipment.find(({ parcel }) => parcel?.kind === 'crate' && parcel.under.length > 0 && parcel.on.length > 0)!;
    const about = facts(crate);
    expect(about.Parcel).toBe(`Plastic crate, ${crate.id}`);
    for (const id of crate.parcel!.under) expect(about['On top of it']).toContain(id);
    for (const id of crate.parcel!.on) expect(about['Rests on']).toContain(id);
    expect(about['Packed with']).toMatch(/: \d+ items, \d+ products?$/);
    expect(Number.parseFloat(about.Weight!)).toBeCloseTo(wholeOf(crate).weight, 1);

    const sack = deliveredUnits(truck, types).find(({ parcel }) => parcel?.kind === 'sack' && parcel.under.length === 0)!;
    expect(facts(sack)['On top of it']).toBe('Nothing, so it can be lifted');
    expect(detailsOf(sack).grasps[0]!.text).toMatch(/^Two hands on the underneath|^Two hands underneath/);
  });

  it('says nothing about the parcels that it was between', () => {
    const { id } = truck.equipment.find(({ parcel }) => parcel && parcel.under.length > 0 && parcel.on.length > 0)!;
    const [own] = openScene(layout, id, load)!.equipment as [(typeof truck.equipment)[number]];
    expect(own.parcel).toMatchObject({ on: [], under: [] });
    const names = detailsOf(own).facts.map(([name]) => name);
    expect(names).toContain('Parcel');
    expect(names).not.toContain('Rests on');
    expect(names).not.toContain('On top of it');
  });

  it('can be found from anything in it', () => {
    const units = deliveredUnits(truck, types);
    const inCrate = units.find(({ parcel }) => !parcel)!;
    expect(containerAround(inCrate, truck.equipment)).toBe(inCrate.location);
    const sack = units.find(({ parcel }) => parcel)!;
    expect(containerAround(sack, truck.equipment)).toBe(sack.id);
    const shelf = openScene(layout, 'A1-016')!;
    expect(containerAround(shelf.equipment[0]!, shelf.equipment)).toBeUndefined();
  });

  it('weighs as much as everything in it', () => {
    const { fill, sort } = parcels.find(({ kind }) => kind === 'milk-crate')!;
    const { products, items } = fillOf(fill!);
    const goods = items.reduce((sum, [index]) => sum + productById(products[index!]!).weight, 0);
    const type = types[sortOf(sort).type!]!;
    const { weight, balance } = wholeOf({ type: 'milk-crate', size: type.size, handling: type.handling!, fill } as never);
    expect(weight).toBeCloseTo(goods + 1.2);
    expect(balance).toBeGreaterThan(0.05);
    expect(balance).toBeLessThan(type.size.height * 0.7);
    expect(products.every((id) => packOf(productById(id)).shape === 'packet')).toBe(true);
  });
});
