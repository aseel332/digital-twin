import { describe, expect, it } from 'vitest';
import { stockLocations } from '../../src/layout/equipment.ts';
import { frontOf } from '../../src/layout/front.ts';
import { boxesOverlap } from '../../src/layout/geometry.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { TASKS } from '../../src/layout/tasks.ts';
import { isFree, obstaclesFrom } from '../../src/player/collide.ts';
import { startingView } from '../../src/player/viewpoint.ts';
import { heapsOf, PRODUCTS } from '../../src/products/catalogue.ts';
import { fillCartons, shelfGrid, stockShelves } from '../../src/products/stock.ts';

const productAt = (code: string) => PRODUCTS.find(({ locations }) => locations.includes(code))!;

describe.each(TASKS)('$id', (task) => {
  const scene = openScene(layout, task.id)!;
  const locations = stockLocations(scene, layout);
  const target = locations.find(({ code }) => code === task.target)!;

  it('opens its place, with the things to use on the floor and clear of everything else', () => {
    expect(scene).toMatchObject({ id: task.id, name: task.name, task });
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
  const task = TASKS.find(({ id }) => id === 'cold-room-picking')!;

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
  const task = TASKS.find(({ id }) => id === 'shelf-restocking')!;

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
