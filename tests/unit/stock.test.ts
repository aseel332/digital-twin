import { describe, expect, it } from 'vitest';
import { rackBays, shelfLocations, type ShelfLocation } from '../../src/layout/racks.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { allNodes, buildTree } from '../../src/layout/tree.ts';
import { packOf, PRODUCTS } from '../../src/products/catalogue.ts';
import { shelfGrid, stockShelves, type Unit } from '../../src/products/stock.ts';

const locations = rackBays(allNodes(buildTree(layout))).flatMap((bay) => shelfLocations(bay, layout.racks));
const locationOf = new Map(locations.map((location) => [location.code, location]));
const SEEDS = [1, 2, 3];
const stores = SEEDS.map((seed) => stockShelves(PRODUCTS, locations, seed));
const units = stores.flat();

type Point = readonly [x: number, y: number];

/** The corners of a unit's base, as it really stands. Round ones get 16 corners. */
function footprint({ product: { size }, x, y, turn, product }: Unit): Point[] {
  const [right, front] = [size.width / 2, size.depth / 2];
  const corners: Point[] =
    packOf(product).shape === 'box'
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

const groups = (list: Unit[]): Unit[][] => [...Map.groupBy(list, (unit) => unit.location).values()];

describe('stockShelves', () => {
  it('fills every location that has a product', () => {
    for (const store of stores) {
      expect(groups(store)).toHaveLength(144);
      expect(new Set(store.map((unit) => unit.id)).size).toBe(store.length);
      expect(store.length).toBeGreaterThan(1000);
    }
  });

  it('keeps every unit inside its own place on the shelf', () => {
    const outside = units.filter((unit) => {
      const { space } = locationOf.get(unit.location)!;
      const fits = footprint(unit).every(
        ([x, y]) => x >= space.x && x <= space.x + space.width && y >= space.y && y <= space.y + space.depth,
      );
      // With room above to lift it out.
      return !fits || unit.up < space.up || unit.up + unit.product.size.height > space.up + space.height - 0.019;
    });
    expect(outside.map((unit) => unit.id)).toEqual([]);
  });

  it('never puts two units in the same spot', () => {
    const clashes = stores.flatMap(groups).flatMap((group) =>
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
      for (const unit of store) {
        const below = unit.on && byId.get(unit.on);
        if (!below) {
          expect(unit.on, unit.id).toBeUndefined();
          expect(unit.up, unit.id).toBeCloseTo(locationOf.get(unit.location)!.space.up);
          continue;
        }
        expect(unit.up, unit.id).toBeCloseTo(below.up + below.product.size.height);
        expect(Math.hypot(unit.x - below.x, unit.y - below.y), unit.id).toBeLessThan(0.005);
      }
    }
  });

  it('never loads a unit with more than it can carry', () => {
    for (const store of stores) {
      const stackedOn = Map.groupBy(store.filter((unit) => unit.on), (unit) => unit.on!);
      const weightAbove = (unit: Unit): number =>
        (stackedOn.get(unit.id) ?? []).reduce((sum, above) => sum + above.product.weight + weightAbove(above), 0);
      const crushed = store.filter((unit) => weightAbove(unit) > packOf(unit.product).carries);
      expect(crushed.map((unit) => unit.id)).toEqual([]);
    }
  });

  it('turns boxes to face the aisle', () => {
    const { facing } = locationOf.get(units[0]!.location)!;
    expect(facing).toBe('high');
    for (const unit of units.filter((each) => packOf(each.product).shape === 'box')) {
      const towardsHighY = Math.cos(unit.turn);
      const wanted = locationOf.get(unit.location)!.facing === 'high' ? 1 : -1;
      expect(towardsHighY * wanted, unit.id).toBeGreaterThan(0.99);
    }
  });

  it('starts near the front edge, where pickers can reach', () => {
    const late = stores.flatMap(groups).filter((group) => {
      const { space, facing } = locationOf.get(group[0]!.location)!;
      const distances = group.map(({ y, product }) =>
        facing === 'high' ? space.y + space.depth - y - product.size.depth / 2 : y - product.size.depth / 2 - space.y,
      );
      // A picker may have emptied the first few columns, but never most of the shelf.
      return Math.min(...distances) > 0.3;
    });
    expect(late.map((group) => group[0]!.location)).toEqual([]);
  });

  it('gives the same store for the same seed, and another for a new seed', () => {
    expect(stockShelves(PRODUCTS, locations, 1)).toEqual(stores[0]);
    expect(stores[1]).not.toEqual(stores[0]);
    // Every seed changes most places, not just a few.
    const [first, second] = [groups(stores[0]!), groups(stores[1]!)];
    expect(first.filter((group, i) => group.length === second[i]!.length).length).toBeLessThan(40);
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
