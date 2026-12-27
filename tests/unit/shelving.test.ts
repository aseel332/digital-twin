import { describe, expect, it } from 'vitest';
import { HEAVY, shareOut, shelve, writePlaces, type Place } from '../../scripts/shelving.ts';
import { stockLocations, trayAt } from '../../src/layout/equipment.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { rackBays } from '../../src/layout/racks.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { allNodes, buildTree } from '../../src/layout/tree.ts';
import { PRODUCTS } from '../../src/products/catalogue.ts';
import type { Product } from '../../src/products/types.ts';

const HEIGHTS = [0.1, 0.5, 0.9, 1.3];

/** A small store with rows of bays that end at the packing tables. The last bay of each aisle is for best sellers. */
function placesIn(aisles: string[], bays: number): Place[] {
  return aisles.flatMap((aisle) =>
    Array.from({ length: bays }, (_, bay) =>
      HEIGHTS.flatMap((height, shelf) =>
        ['A', 'B', 'C'].map((bin, index): Place => ({
          code: `L0-${aisle}-00${bay + 1}-0${shelf + 1}-${bin}`,
          bay: `${aisle}-00${bay + 1}`,
          space: { x: bay * 1.2 + index * 0.4, y: 0, up: height, width: 0.4, depth: 0.4, height: 0.3 },
          aisle,
          height,
          fast: bay === bays - 1,
        })),
      ),
    ).flat(),
  );
}

function productOf(id: string, category: string, sales: number, weight = 0.2): Product {
  return { ...PRODUCTS[0]!, id, category, sales, weight, locations: [] };
}

describe('shelve', () => {
  const places = placesIn(['A1', 'A2'], 5);
  const placeOf = new Map(places.map((place) => [place.code, place]));
  const products = ['Tea', 'Soap', 'Snacks', 'Toys'].flatMap((category) => [
    ...[50, 20, 10, 5, 1].map((sales) => productOf(`${category}-${sales}`, category, sales)),
    productOf(`${category}-heavy`, category, 15, 2),
  ]);
  const chosen = shelve(products, places);
  const of = (id: string): Place[] => chosen.get(id)!.map((code) => placeOf.get(code)!);
  const normal = (id: string): Place[] => of(id).filter(({ fast }) => !fast);

  it('fills every place, once', () => {
    const codes = [...chosen.values()].flat();
    expect(codes.toSorted()).toEqual(places.map(({ code }) => code).toSorted());
    for (const { id } of products) expect(of(id).length, id).toBeGreaterThan(0);
  });

  it('gives each category its own bays in one aisle', () => {
    const owners = Map.groupBy(
      products.flatMap(({ id, category }) => normal(id).map(({ bay }) => ({ bay, category }))),
      ({ bay }) => bay,
    );
    for (const [bay, own] of owners) expect(new Set(own.map(({ category }) => category)).size, bay).toBe(1);
    for (const [category, own] of Map.groupBy(products, (each) => each.category)) {
      expect(new Set(own.flatMap(({ id }) => of(id).map(({ aisle }) => aisle))).size, category).toBe(1);
    }
  });

  it('gives best sellers more places, closer to hand', () => {
    const average = (id: string, value: (place: Place) => number): number =>
      normal(id).reduce((sum, place) => sum + value(place), 0) / normal(id).length;
    for (const category of ['Tea', 'Soap', 'Snacks', 'Toys']) {
      const [best, worst] = [`${category}-50`, `${category}-1`];
      expect(normal(best).length).toBeGreaterThan(normal(worst).length);
      const effort = ({ height, space }: Place): number => Math.abs(height - 1) - space.x * 0.1;
      expect(average(best, effort)).toBeLessThan(average(worst, effort));
    }
  });

  it('puts best sellers closest to packing on shelves of the same height', () => {
    const shelves = places.filter(({ aisle, height, fast }) => aisle === 'A1' && height === 0.9 && !fast);
    const two = shelve([productOf('slow', 'Tea', 5), productOf('quick', 'Tea', 6)], shelves);
    const furthest = (id: string): number => Math.min(...two.get(id)!.map((code) => placeOf.get(code)!.space.x));
    expect(furthest('quick')).toBeGreaterThan(furthest('slow'));
  });

  it('gives only the best sellers a second place, next to the packing tables', () => {
    const second = products.filter(({ id }) => of(id).some(({ fast }) => fast));
    // One bay in each aisle, with a whole shelf for each product.
    expect(second).toHaveLength(2 * HEIGHTS.length);
    expect(Math.min(...second.map(({ sales }) => sales))).toBeGreaterThanOrEqual(15);
  });

  it('keeps heavy products low', () => {
    for (const { id, weight } of products.filter((product) => product.weight > HEAVY.weight)) {
      expect(weight).toBe(2);
      expect(Math.max(...of(id).map(({ height }) => height)), id).toBeLessThanOrEqual(HEAVY.highest);
    }
  });

  it('leaves high places empty rather than put something heavy there', () => {
    const heavy = [1, 2, 3].map((number) => productOf(`rice-${number}`, 'Rice', number, 5));
    const codes = [...shelve(heavy, placesIn(['A1'], 3)).values()].flat();
    expect(codes).toHaveLength(3 * 9);
    expect(codes.filter((code) => placeOf.get(code)!.height > HEAVY.highest)).toEqual([]);
  });

  it('uses single places when too few are free for whole bays', () => {
    const [tea, soap] = [productOf('new-tea', 'Tea', 20), productOf('new-soap', 'Soap', 10)];
    const bay = places.filter((place) => place.bay === 'A2-003');
    const shared = shelve([tea, soap], bay);
    expect([...shared.values()].flat().toSorted()).toEqual(bay.map(({ code }) => code).toSorted());
    expect([...shared.values()].map((codes) => codes.length)).toEqual([6, 6]);

    const nearPacking = places.filter(({ fast }) => fast).slice(0, 3);
    expect(shelve([tea], nearPacking).get('new-tea')).toHaveLength(3);
  });

  it('finds the only low shelf for something heavy, in any aisle', () => {
    const [low, high] = [places.filter(({ code }) => code.startsWith('L0-A1-003-01')), places.filter(({ code }) => code.startsWith('L0-A2-003-04'))];
    const heavy = productOf('new-rice', 'Rice', 1, 2);
    expect(shelve([heavy], [...low, ...high]).get('new-rice')!.toSorted()).toEqual(low.map(({ code }) => code));
    // Tea would rather have the lower one too, but rice has no other choice.
    const [lower, higher] = ['L0-A1-003-03-A', 'L0-A2-003-04-A'].map((code) => placeOf.get(code)!);
    const chosen = shelve([productOf('new-tea', 'Tea', 99), heavy], [lower!, higher!]);
    expect([chosen.get('new-tea'), chosen.get('new-rice')]).toEqual([[higher!.code], [lower!.code]]);
  });

  it('says which products are left without a place', () => {
    const many = Array.from({ length: 30 }, (_, i) => productOf(`tea-${i}`, 'Tea', 30 - i));
    expect(() => shelve(many, placesIn(['A1'], 2))).toThrow('There is no free place for: tea-24, tea-25, tea-26, tea-27, tea-28, tea-29');
    expect(() => shelve(many.slice(0, 1), [])).toThrow('tea-0');
    const high = places.filter(({ height }) => height > HEAVY.highest);
    expect(() => shelve([productOf('new-rice', 'Rice', 1, 2)], high)).toThrow('new-rice');
  });
});

describe('writePlaces', () => {
  const chosen = new Map([['tea', ['L0-A1-001-01-A', 'L0-A1-001-01-B']]]);

  it('fills in only the empty places, and keeps everything else as it was', () => {
    const text = '[\n  { "id": "tea", "price": 5, "locations": [] },\n  { "id": "soap", "locations": [] }\n]\n';
    const written = '[\n  { "id": "tea", "price": 5, "locations": ["L0-A1-001-01-A", "L0-A1-001-01-B"] },\n  { "id": "soap", "locations": [] }\n]\n';
    expect(writePlaces(text, chosen)).toBe(written);
    expect(writePlaces(text.replaceAll(': ', ':').replaceAll('{ ', '{'), chosen)).toContain('"locations": ["L0-A1-001-01-A"');
  });

  it('refuses a product that it can not find, rather than losing its places', () => {
    expect(() => writePlaces('[\n  {\n    "id": "tea",\n    "locations": []\n  }\n]', chosen)).toThrow('tea');
    expect(() => writePlaces('[]', chosen)).toThrow('tea');
    expect(() => writePlaces('{ "id": "tea", "locations": ["L0-A1-009-01-A"] }', chosen)).toThrow('tea');
  });
});

describe('shareOut', () => {
  it('divides in proportion, with at least one for each', () => {
    expect(shareOut([1, 1, 1], 6)).toEqual([2, 2, 2]);
    expect(shareOut([100, 1], 10)).toEqual([9, 1]);
    expect(shareOut([3, 2, 1], 3)).toEqual([1, 1, 1]);
    expect(shareOut([3, 2, 1], 2)).toEqual([1, 1, 0]);
    const shares = shareOut([5, 3, 9, 2, 2], 17);
    expect(shares.reduce((a, b) => a + b)).toBe(17);
  });
});

describe('the store', () => {
  const nodes = allNodes(buildTree(layout));
  const fast = new Set(nodes.filter(({ type }) => type === 'rack-bay-fast').map(({ id }) => id));
  const aisleOf = (code: string): string => code.slice(3, 5);
  const isFast = (code: string): boolean => fast.has(code.slice(3, 9));
  const inRacks = PRODUCTS.filter(({ zone }) => zone === 'racks');

  it('keeps each category in one aisle, and food away from cleaning products', () => {
    for (const [category, own] of Map.groupBy(inRacks, (each) => each.category)) {
      expect(new Set(own.flatMap(({ locations }) => locations.map(aisleOf))).size, category).toBe(1);
    }
    const aisles = (category: string) => new Set(inRacks.filter((each) => each.category === category).flatMap(({ locations }) => locations.map(aisleOf)));
    expect(aisles('Laundry')).toEqual(new Set(['A3']));
    const food = inRacks.filter((each) => each.food && each.locations.some((code) => aisleOf(code) === 'A3'));
    expect(food.map(({ category }) => category).filter((category) => category !== 'Health and first aid')).toEqual([]);
  });

  it('has a second place next to packing for the best sellers of the new aisles', () => {
    for (const aisle of ['A0', 'A2', 'A3', 'A4']) {
      const own = inRacks.filter(({ locations }) => aisleOf(locations[0]!) === aisle);
      const [near, others] = [own.filter(({ locations }) => locations.some(isFast)), own.filter(({ locations }) => !locations.some(isFast))];
      expect(near).toHaveLength(6 * [...fast].filter((bay) => bay.startsWith(aisle)).length);
      expect(Math.min(...near.map(({ sales }) => sales)), aisle).toBeGreaterThanOrEqual(Math.max(...others.map(({ sales }) => sales)) - 3);
    }
  });

  it('fills every place in the cold rooms, with heavy products low down', () => {
    const cold = stockLocations(openScene(layout)!, layout).filter(({ code }) => /^L0-(FV|CH|FZ)-/.test(code));
    const productAt = new Map(PRODUCTS.flatMap((product) => product.locations.map((code) => [code, product] as const)));
    expect(cold).toHaveLength(279);
    expect(cold.filter(({ code }) => !productAt.has(code)).map(({ code }) => code)).toEqual([]);
    for (const { code, space } of cold) {
      const { id, weight } = productAt.get(code)!;
      if (weight > HEAVY.weight) expect(space.up, `${id} at ${code}`).toBeLessThan(HEAVY.highest);
    }
  });

  it('keeps ice cream tubs in blue bins, and everything else in the freezer on the shelves', () => {
    for (const { id, pack, locations } of PRODUCTS.filter(({ zone }) => zone === 'freezer')) {
      const inBins = new Set(locations.map((code) => trayAt({ code, bay: code.slice(3, 9) }, layout.racks)));
      expect(inBins, id).toEqual(new Set([pack === 'tub' ? 'blue-bin' : undefined]));
    }
  });

  it('has racks in every aisle and cold room', () => {
    expect(new Set(rackBays(nodes).map(({ id }) => id.slice(0, 2)))).toEqual(new Set(['A0', 'A1', 'A2', 'A3', 'A4', 'FV', 'CH', 'FZ']));
  });
});
