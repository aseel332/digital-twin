import { describe, expect, it } from 'vitest';
import { stockLocations } from '../../src/layout/equipment.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import type { ShelfLocation } from '../../src/layout/racks.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { isBoxy, packOf, PRODUCTS } from '../../src/products/catalogue.ts';
import { choosePile, fillCartons, shelfGrid, stockShelves, type Unit } from '../../src/products/stock.ts';

const locations = stockLocations(openScene(layout)!, layout);
const locationOf = new Map(locations.map((location) => [location.code, location]));
const SEEDS = [1, 2, 3];
const stores = SEEDS.map((seed) => stockShelves(PRODUCTS, locations, seed));
const units = stores.flat();
/** Packets lie in piles. Everything else keeps its shape and stands in stacks. */
const isPacket = (unit: Unit): boolean => unit.packet !== undefined;

type Point = readonly [x: number, y: number];

/** The corners of a unit seen from above, as it really stands. Round ones get 16 corners. */
function footprint({ product, packet, x, y, turn }: Unit): Point[] {
  const { size } = product;
  const [right, front] = [size.width / 2, size.depth / 2];
  if (packet) {
    const { low, high } = packet.model;
    const [cos, { width, depth }] = [Math.cos(turn), packet.scale];
    return [low, high].map((corner) => [x + corner.x * width * cos, y + corner.y * depth * cos]);
  }
  const corners: Point[] =
    isBoxy(product)
      ? [[right, front], [-right, front], [-right, -front], [right, -front]]
      : Array.from({ length: 16 }, (_, i) => [right * Math.cos((i * Math.PI) / 8), right * Math.sin((i * Math.PI) / 8)]);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return corners.map(([a, b]) => [x + a * cos + b * sin, y - a * sin + b * cos]);
}

/** Two shapes without dents are apart if a straight line fits between them, along one of their edges. */
function overlap(a: Point[], b: Point[]): boolean {
  return [a, b].every((shape) =>
    shape.every((from, i) => {
      const to = shape[(i + 1) % shape.length]!;
      const across = ([x, y]: Point): number => (to[1] - from[1]) * x - (to[0] - from[0]) * y;
      const [ofA, ofB] = [a.map(across), b.map(across)];
      return Math.max(...ofA) > Math.min(...ofB) + 1e-9 && Math.max(...ofB) > Math.min(...ofA) + 1e-9;
    }),
  );
}

/** How far a unit reaches above its base. */
function heightOf({ product, packet }: Unit): number {
  return packet ? packet.model.high.up * packet.scale.height : product.size.height;
}

const groups = (list: Unit[]): Unit[][] => [...Map.groupBy(list, (unit) => unit.location).values()];

describe('stockShelves', () => {
  it('fills the whole store, except for a few places that have sold out', () => {
    const places = PRODUCTS.flatMap((product) => product.locations);
    expect(places.toSorted()).toEqual(locations.map(({ code }) => code).toSorted());
    for (const store of stores) {
      const soldOut = places.length - groups(store).length;
      expect(soldOut / places.length).toBeGreaterThan(0.02);
      expect(soldOut / places.length).toBeLessThan(0.12);
      expect(new Set(store.map((unit) => unit.id)).size).toBe(store.length);
      expect(store.length).toBeGreaterThan(10_000);
    }
  });

  it('never runs out of a product completely', () => {
    for (const store of stores) expect(new Set(store.map((unit) => unit.product)).size).toBe(PRODUCTS.length);
  });

  it('leaves most places half empty, as in a busy store', () => {
    const shares = stores.flatMap(groups).filter((group) => !isPacket(group[0]!)).map((group) => {
      const { across, deep, layers } = shelfGrid(group[0]!.product, locationOf.get(group[0]!.location)!);
      return group.length / Math.min(across * deep * layers, 24);
    });
    const average = shares.reduce((sum, share) => sum + share) / shares.length;
    expect(average).toBeGreaterThan(0.35);
    expect(average).toBeLessThan(0.55);
    expect(Math.min(...shares)).toBeLessThan(0.2);
    expect(Math.max(...shares)).toBeGreaterThan(0.85);
  });

  it('puts a chosen number of units in a place, sold out or not', () => {
    const counts = { 'L0-A1-002-04-B': 9, 'L0-A1-006-04-B': 2 };
    for (const seed of SEEDS) {
      const store = stockShelves(PRODUCTS, locations, seed, counts);
      for (const [code, count] of Object.entries(counts)) {
        expect(store.filter((unit) => unit.location === code)).toHaveLength(count);
      }
    }
    for (const code of Object.keys(counts)) {
      expect(() => stockShelves(PRODUCTS, locations, 1, { [code]: 99 })).toThrow(code);
    }
  });

  it('keeps every unit inside its own place on the shelf', () => {
    const outside = units.filter((unit) => {
      const { space } = locationOf.get(unit.location)!;
      const fits = footprint(unit).every(
        ([x, y]) => x >= space.x && x <= space.x + space.width && y >= space.y && y <= space.y + space.depth,
      );
      // With room above to lift it out.
      return !fits || unit.up < space.up || unit.up + heightOf(unit) > space.up + space.height - 0.019;
    });
    expect(outside.map((unit) => unit.id)).toEqual([]);
  });

  it('never puts two units in the same spot', () => {
    // piles.test.ts checks this for packets, with their real shapes.
    const stacks = stores.flatMap((store) => groups(store.filter((unit) => !isPacket(unit))));
    const clashes = stacks.flatMap((group) =>
      group.flatMap((a, index) =>
        group
          .slice(index + 1)
          .filter((b) => Math.abs(a.up - b.up) < 0.001 && overlap(footprint(a), footprint(b)))
          .map((b) => `${a.id} and ${b.id}`),
      ),
    );
    expect(clashes).toEqual([]);
  });

  it('stands every unit on the shelf or squarely on another one', () => {
    for (const store of stores) {
      const byId = new Map(store.map((unit) => [unit.id, unit]));
      for (const unit of store.filter((each) => !isPacket(each))) {
        const [below, ...others] = unit.on.map((id) => byId.get(id)!);
        expect(others, unit.id).toEqual([]);
        if (!below) {
          expect(unit.up, unit.id).toBeCloseTo(locationOf.get(unit.location)!.space.up);
          continue;
        }
        expect(unit.up, unit.id).toBeCloseTo(below.up + below.product.size.height);
        expect(Math.hypot(unit.x - below.x, unit.y - below.y), unit.id).toBeLessThan(0.005);
      }
    }
  });

  it('lays every packet on the shelf or on packets that are still there', () => {
    for (const store of stores) {
      const byId = new Map(store.map((unit) => [unit.id, unit]));
      const packets = store.filter(isPacket);
      expect(packets.length).toBeGreaterThan(300);
      for (const unit of packets) {
        const height = unit.up - locationOf.get(unit.location)!.space.up;
        if (unit.on.length === 0) expect(height, unit.id).toBeCloseTo(0);
        for (const id of unit.on) expect(byId.get(id)?.location, `${unit.id} on ${id}`).toBe(unit.location);
      }
    }
  });

  it('never loads a unit with more than it can carry', () => {
    for (const store of stores) {
      const byId = new Map(store.map((unit) => [unit.id, unit]));
      const loads = new Map<string, number>();
      // Units come after everything they lie on, so going backwards starts at the top.
      for (const unit of store.toReversed()) {
        const load = unit.product.weight + (loads.get(unit.id) ?? 0);
        for (const id of unit.on) loads.set(id, (loads.get(id) ?? 0) + load / unit.on.length);
      }
      const weightAbove = (unit: Unit): number => loads.get(unit.id) ?? 0;
      expect([...loads.keys()].filter((id) => !byId.has(id))).toEqual([]);
      const crushed = store.filter((unit) => weightAbove(unit) > packOf(unit.product).carries);
      expect(crushed.map((unit) => unit.id)).toEqual([]);
    }
  });

  it('turns boxes to face the aisle', () => {
    for (const unit of units.filter((each) => isBoxy(each.product))) {
      const towardsHighY = Math.cos(unit.turn);
      const wanted = locationOf.get(unit.location)!.facing === 'high' ? 1 : -1;
      expect(towardsHighY * wanted, unit.id).toBeGreaterThan(0.99);
    }
  });

  it('starts near the front edge, where pickers can reach', () => {
    const late = stores.flatMap(groups).filter((group) => {
      const { space, facing } = locationOf.get(group[0]!.location)!;
      const distances = group.flatMap(footprint).map(([, y]) => (facing === 'high' ? space.y + space.depth - y : y - space.y));
      // A picker may have emptied the first few columns, but never most of the shelf.
      return Math.min(...distances) > 0.3;
    });
    expect(late.map((group) => group[0]!.location)).toEqual([]);
  });

  it('gives the same store for the same seed, and another for a new seed', () => {
    expect(stockShelves(PRODUCTS, locations, 1)).toEqual(stores[0]);
    expect(stores[1]).not.toEqual(stores[0]);
    // Every seed changes most places, not just a few.
    const [first, second] = [0, 1].map((store) => new Map(groups(stores[store]!).map((group) => [group[0]!.location, group.length])));
    const same = locations.filter(({ code }) => first!.get(code) === second!.get(code));
    expect(same.length / locations.length).toBeLessThan(0.15);
  });

  it('fills a bay the same way when it is opened by itself', () => {
    const own = locations.filter((location) => location.bay === 'A1-002');
    expect(stockShelves(PRODUCTS, own, 1)).toEqual(stores[0]!.filter((unit) => unit.location.startsWith('L0-A1-002')));
  });

  it('says which product is too big for its shelf', () => {
    const giant = { ...PRODUCTS[0]!, size: { width: 0.5, depth: 0.1, height: 0.1 } };
    expect(() => stockShelves([giant], locations, 1)).toThrow(giant.id);
  });
});

describe('fillCartons', () => {
  const { equipment } = openScene(layout)!;
  const everything = fillCartons(PRODUCTS, equipment);
  const open = equipment.filter(({ type }) => type === 'open-carton');
  const carton = open.find(({ id }) => id === 'carton-6')!;

  it('fills open cartons with as much as they hold, and leaves closed ones alone', () => {
    expect(open).toHaveLength(3);
    const byCarton = Map.groupBy(everything, ({ location }) => location);
    expect([...byCarton].map(([id, { length }]) => [id, length])).toEqual(open.map(({ id, holds }) => [id, holds!.count]));
    expect(new Set(everything.map((unit) => unit.id)).size).toBe(everything.length);
  });

  it.each(open)('packs everything inside $id, without overlaps', ({ id: own, inside }) => {
    const { x, y, up, width, depth, height } = inside!;
    const packed = everything.filter(({ location }) => location === own);
    for (const unit of packed) {
      for (const [cornerX, cornerY] of footprint(unit)) {
        expect(cornerX > x && cornerX < x + width && cornerY > y && cornerY < y + depth, unit.id).toBe(true);
      }
      expect(unit.up + heightOf(unit)).toBeLessThan(up + height);
      const below = packed.find(({ id }) => id === unit.on[0]);
      expect(unit.up, unit.id).toBeCloseTo(below ? below.up + heightOf(below) : up);
      const others = packed.filter((other) => other !== unit && other.up === unit.up);
      expect(others.some((other) => overlap(footprint(other), footprint(unit))), unit.id).toBe(false);
    }
  });

  it('refuses more than fits, soft packets and unknown products', () => {
    const holding = (product: string, count: number) => () => fillCartons(PRODUCTS, [{ ...carton, holds: { product, count } }]);
    expect(holding('glucose-biscuits', 17)).toThrow('carton-6');
    expect(holding('toor-dal', 1)).toThrow('carton-6');
    expect(holding('moon-rocks', 1)).toThrow('moon-rocks');
  });
});

describe('choosePile', () => {
  it('never puts the same pile next to itself, along a shelf or above another', () => {
    const chosen = (bay: number, shelf: number, bin: number, seed: number): string => {
      const code = `L0-A1-${String(bay).padStart(3, '0')}-0${shelf}-${'ABC'[bin]}`;
      const { pile, backwards } = choosePile(code, seed, 3);
      return `${pile} ${backwards}`;
    };
    for (const seed of SEEDS) {
      for (let place = 0; place < 18 * 3; place++) {
        for (let shelf = 1; shelf <= 6; shelf++) {
          const own = chosen(1 + Math.floor(place / 3), shelf, place % 3, seed);
          const next = place + 1;
          expect(chosen(1 + Math.floor(next / 3), shelf, next % 3, seed)).not.toBe(own);
          if (shelf < 6) expect(chosen(1 + Math.floor(place / 3), shelf + 1, place % 3, seed)).not.toBe(own);
        }
      }
    }
  });

  it('uses every pile, both ways round', () => {
    // The large sacks on pallets have only a few places, so not all of their piles are used at once.
    const packets = units.filter((unit) => isPacket(unit) && unit.product.zone === 'racks' && unit.id.endsWith('/1'));
    const used = new Set(packets.map(({ packet, location, turn }) => `${packet!.model.model} ${(turn === 0) === (locationOf.get(location)!.facing === 'high')}`));
    expect(used.size).toBe(4 * 3 * 2);
  });

  it('gives every seed its own arrangement, whatever the number', () => {
    const arrangements = Array.from({ length: 40 }, (_, i) => choosePile('L0-A1-001-01-A', i + 1, 3));
    expect(new Set(arrangements.map(({ pile, backwards }) => `${pile} ${backwards}`)).size).toBe(6);
    for (const seed of [-1, -5000, -123456, 2 ** 40]) expect([0, 1, 2]).toContain(choosePile('L0-A1-001-01-A', seed, 3).pile);
    expect(stockShelves(PRODUCTS, locations, -5000).length).toBeGreaterThan(10_000);
  });

  it('says when a code is not a shelf location', () => {
    expect(() => choosePile('L0-DOCK', 1, 3)).toThrow('L0-DOCK');
  });
});

describe('shelfGrid', () => {
  const space: Pick<ShelfLocation, 'space'> = locations[0]!;
  const grid = (id: string) => shelfGrid(PRODUCTS.find((product) => product.id === id)!, space);

  it('stacks sturdy packs, but never bottles', () => {
    expect(grid('water-500ml').layers).toBe(1);
    expect(grid('condensed-milk').layers).toBe(3);
  });

  it('places small things side by side', () => {
    expect(grid('garam-masala').across).toBe(5);
    expect(grid('corn-flakes').across).toBe(1);
  });
});
