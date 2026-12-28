import { describe, expect, it } from 'vitest';
import { stockLocations, type Equipment } from '../../src/layout/equipment.ts';
import { frontOf } from '../../src/layout/front.ts';
import { boxesOverlap } from '../../src/layout/geometry.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { pigeonholesIn } from '../../src/layout/pigeonholes.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { TASKS } from '../../src/layout/tasks.ts';
import { isClosedBag, itemsIn, orderBy } from '../../src/orders/orders.ts';
import { isFree, obstaclesFrom } from '../../src/player/collide.ts';
import { startingView } from '../../src/player/viewpoint.ts';
import { deliveredUnits } from '../../src/parcels/loads.ts';
import { orderFill, sortOf } from '../../src/parcels/parcels.ts';
import { heapsOf, productById, PRODUCTS } from '../../src/products/catalogue.ts';
import { fillCartons, shelfGrid, stockShelves } from '../../src/products/stock.ts';

const productAt = (code: string) => PRODUCTS.find(({ locations }) => locations.includes(code))!;

/** Tasks about a place on a shelf. The others are about a parcel or a crate. */
const shelfTasks = TASKS.filter(({ stock }) => stock !== undefined).map((task) => ({ ...task, place: task.place!, stock: task.stock! }));

describe.each(shelfTasks)('$id', (task) => {
  const scene = openScene(layout, task.id)!;
  const locations = stockLocations(scene, layout);
  const target = locations.find(({ code }) => code === task.target)!;

  it('opens its place, with the things to use on the floor and clear of everything else', () => {
    expect(scene).toMatchObject({ id: task.id, name: task.name, task: { id: task.id } });
    const alone = openScene(layout, task.place)!;
    expect(scene.building).toBe(alone.building);
    expect(scene.racks).toEqual(alone.racks);
    expect(scene.racks.map(({ id }) => id)).toContain(target.bay);
    const isTool = ({ id }: { id: string }): boolean => task.objects.some((object) => object.id === id);
    const tools = scene.blocks.filter(isTool);
    expect(new Set(tools.map(({ id }) => id)).size).toBe(task.objects.length);
    expect(scene.blocks.filter((block) => !isTool(block))).toEqual(alone.blocks);
    expect(tools.filter((tool) => alone.blocks.some((block) => boxesOverlap(tool, block)))).toEqual([]);
    expect(Math.min(...tools.map(({ up }) => up))).toBe(0);
  });

  it('starts where a person can stand, and walk to the marked place', () => {
    const { from } = startingView(scene);
    const blocked = obstaclesFrom(scene.blocks);
    expect(isFree(from, blocked, scene.area)).toBe(true);
    const front = frontOf(scene.racks.find(({ id }) => id === target.bay)!.box, target.facing);
    const corner = front.at(0, 0);
    const across = Math.hypot(target.label.x - corner.x, target.label.y - corner.y);
    expect(isFree(front.at(across, -0.45), blocked, scene.area)).toBe(true);
  });

  it('starts with the right number of products at the marked place, whatever the seed', () => {
    for (const seed of [1, 2, 3]) {
      const units = stockShelves(PRODUCTS, locations, seed, { [task.target]: task.stock });
      expect(units.filter(({ location }) => location === task.target)).toHaveLength(task.stock);
    }
  });

  it('has a goal that names the product', () => {
    const { name } = productAt(target.code);
    expect(task.goal.toLowerCase()).toContain(name.toLowerCase());
  });
});

describe('cold-room-picking', () => {
  const task = shelfTasks.find(({ id }) => id === 'cold-room-picking')!;

  it('asks for as many loose pieces as weigh what it says, out of more', () => {
    const [, count, grams] = /Pick (\d+) .*about (\d+) g/.exec(task.goal)!.map(Number);
    const product = productAt(task.target);
    expect(count! * product.weight * 1000).toBeGreaterThan(grams! * 0.95);
    expect(count! * product.weight * 1000).toBeLessThan(grams! * 1.05);
    expect(task.stock).toBeGreaterThan(count! * 2);
    expect(heapsOf(product)).toMatchObject({ kept: 'bin' });
    expect(heapsOf(product).cover).toBeUndefined();
  });

  it('has a scale to weigh them on, and leaves the rest of the room as it is', () => {
    const scene = openScene(layout, task.id)!;
    expect(scene.equipment.map(({ type }) => type)).toContain('weighing-scale');
    const [own, room] = [scene, openScene(layout, 'produce')!].map((each) => stockShelves(PRODUCTS, stockLocations(each, layout), 1, { [task.target]: task.stock }));
    expect(own).toEqual(room);
  });
});

describe('shelf-restocking', () => {
  const task = shelfTasks.find(({ id }) => id === 'shelf-restocking')!;

  it('brings the right product, and there is room for all of it', () => {
    const scene = openScene(layout, task.id)!;
    const fresh = fillCartons(PRODUCTS, scene.equipment);
    const product = productAt(task.target);
    expect(new Set(fresh.map((unit) => unit.product))).toEqual(new Set([product]));
    const target = stockLocations(scene, layout).find(({ code }) => code === task.target)!;
    const { across, deep, layers } = shelfGrid(product, target);
    expect(fresh.length + task.stock).toBeLessThanOrEqual(across * deep * layers);
  });
});

describe('truck-unloading', () => {
  const task = TASKS.find(({ id }) => id === 'truck-unloading')!;
  const scene = openScene(layout, task.id)!;
  const parcels = new Map([...scene.sacks, ...scene.equipment.flatMap(({ parcel }) => parcel ?? [])].map((parcel) => [parcel.id, parcel]));

  it('is about a parcel near the door that others have to be moved for first', () => {
    const target = parcels.get(task.target)!;
    expect(target.under.length).toBeGreaterThan(0);
    const [{ box }] = scene.trucks as [(typeof scene.trucks)[number]];
    expect(box.x + box.width - target.place.x).toBeLessThan(0.6);
    // At least one of the parcels on top can be taken straight away.
    const above = (id: string): string[] => parcels.get(id)!.under.flatMap((next) => [next, ...above(next)]);
    expect(above(task.target).some((id) => parcels.get(id)!.under.length === 0)).toBe(true);
    expect(above(task.target).length).toBeLessThan(5);
  });

  it('names the product, and has the load it says, whatever the address asks for', () => {
    const { holds } = sortOf(parcels.get(task.target)!.sort);
    expect(task.goal.toLowerCase()).toContain(productById(holds!.product).name.toLowerCase());
    expect(openScene(layout, task.id, { pattern: 'tidy', seed: 4 })!.sacks).toEqual(scene.sacks);
    expect(scene.sacks).toEqual(openScene(layout, 'truck', task.load)!.sacks);
  });

  it('starts behind the truck, with room to stand', () => {
    expect(isFree(startingView(scene).from, obstaclesFrom(scene.blocks), scene.area)).toBe(true);
  });
});

describe('crate-unpacking', () => {
  const task = TASKS.find(({ id }) => id === 'crate-unpacking')!;
  const scene = openScene(layout, task.id)!;
  const units = deliveredUnits(scene, layout.types);

  it('asks for all units of a product that is mixed with others', () => {
    const wanted = units.filter(({ product }) => product.id === task.product);
    expect(Number(/\d+/.exec(task.goal)![0])).toBe(wanted.length);
    expect(task.goal.toLowerCase()).toContain(wanted[0]!.product.name.toLowerCase());
    expect(new Set(wanted.map(({ location }) => location))).toEqual(new Set([task.target]));
    expect(units.length).toBeGreaterThan(wanted.length * 4);
  });

  it('has an empty crate next to the full one, on the floor', () => {
    expect(scene.equipment.map(({ id }) => id)).toEqual(['mixed-crate', 'order-crate']);
    // Nothing else is drawn, so the crates can be seen.
    expect([...scene.objects, ...scene.racks, ...scene.trucks, ...scene.sacks]).toEqual([]);
    const [full, empty] = scene.equipment as [Equipment, Equipment];
    expect([full.up, empty.up]).toEqual([0, 0]);
    expect(Math.abs(full.x - empty.x)).toBeGreaterThan(full.size.width + 0.1);
    expect(units.filter(({ location }) => location === empty.id)).toEqual([]);
    expect(isFree(startingView(scene).from, obstaclesFrom(scene.blocks), scene.area)).toBe(true);
  });
});

describe('bagging', () => {
  const task = TASKS.find(({ id }) => id === 'bagging')!;
  const scene = openScene(layout, task.id)!;
  const thing = (id: string): Equipment => scene.equipment.find((each) => each.id === id)!;

  it('starts with a full crate, an empty bag and a screen, all on the free table', () => {
    const table = thing(task.place!);
    const own = task.objects.map(({ id }) => thing(id));
    for (const each of own) {
      expect(each.up, each.id).toBe(table.size.height);
      expect(Math.abs(each.x - table.x) + each.size.width / 2, each.id).toBeLessThanOrEqual(table.size.width / 2);
      expect(Math.abs(each.y - table.y) + each.size.depth / 2, each.id).toBeLessThanOrEqual(table.size.depth / 2);
    }
    const tools = scene.blocks.filter(({ id }) => task.objects.some((object) => object.id === id));
    expect(new Set(tools.map(({ id }) => id)).size).toBe(task.objects.length);
    expect(tools.filter((tool) => tools.some((other) => other.id !== tool.id && boxesOverlap(tool, other)))).toEqual([]);
    expect(isFree(startingView(scene).from, obstaclesFrom(scene.blocks), scene.area)).toBe(true);
  });

  it('says which order it is, and how many items it has', () => {
    const [, items, number] = /all (\d+) items of order (\d+)/.exec(task.goal)!;
    const order = orderBy(number!);
    expect(itemsIn(order)).toBe(Number(items));
    expect(thing(task.target).fill).toBe(orderFill(number!, 'crate'));
    expect(deliveredUnits(scene, layout.types)).toHaveLength(Number(items));
    expect(thing('bag-screen').order).toBe(number);
    // What it warns about is really in the order, and the bag is the right size.
    expect(Object.keys(order.goods)).toEqual(expect.arrayContaining(['eggs-6', 'white-bread']));
    expect(thing('empty-bag').type).toBe('paper-bag');
  });
});

describe('pigeonhole-drop-off', () => {
  const task = TASKS.find(({ id }) => id === 'pigeonhole-drop-off')!;
  const scene = openScene(layout, task.id)!;
  const bag = scene.equipment.find(({ id }) => id === 'packed-order')!;
  const rack = scene.pigeonholes[0]!;
  const holes = pigeonholesIn(rack);
  const target = holes.find(({ code }) => code === task.target)!;

  it('asks for the pigeonhole that is printed on the bag, which is free, between two that are taken', () => {
    expect(task.goal).toContain(`order ${bag.order}`);
    expect(orderBy(bag.order!).pigeonhole).toBe(target.number);
    const taken = (number: number): boolean =>
      scene.equipment.some(({ type, order }) => isClosedBag(type) && order !== bag.order && orderBy(order!).pigeonhole === number);
    expect([-1, 0, 1].map((by) => taken(target.number + by))).toEqual([true, false, true]);
    expect([-1, 1].map((by) => holes.find(({ number }) => number === target.number + by)!.row)).toEqual([target.row, target.row]);
  });

  it('starts with the bag on a table, within a few steps of its pigeonhole', () => {
    const table = scene.equipment.find(({ id }) => id === 'bag-table')!;
    expect(bag.up).toBeCloseTo(table.size.height);
    expect(Math.hypot(bag.x - table.x, bag.y - table.y)).toBeLessThan(0.4);
    const front = frontOf(target.space, rack.facing);
    const blocked = obstaclesFrom(scene.blocks);
    expect(isFree(front.at(front.width / 2, -0.4), blocked, scene.area)).toBe(true);
    expect(Math.hypot(bag.x - target.space.x, bag.y - target.space.y)).toBeLessThan(3);
    expect(isFree(startingView(scene).from, blocked, scene.area)).toBe(true);
  });
});

it('covers every step from truck to pigeonhole', () => {
  expect(TASKS.map(({ id }) => id).toSorted()).toEqual([
    'bagging', 'cold-room-picking', 'crate-unpacking', 'pigeonhole-drop-off', 'shelf-picking', 'shelf-restocking', 'truck-unloading',
  ]);
});
