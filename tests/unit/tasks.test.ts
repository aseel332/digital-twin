import { describe, expect, it } from 'vitest';
import { stockLocations } from '../../src/layout/equipment.ts';
import { boxesOverlap } from '../../src/layout/geometry.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { TASKS } from '../../src/layout/tasks.ts';
import { PRODUCTS } from '../../src/products/catalogue.ts';
import { fillCartons, shelfGrid, stockShelves } from '../../src/products/stock.ts';

const productAt = (code: string) => PRODUCTS.find(({ locations }) => locations.includes(code))!;

describe.each(TASKS)('$id', (task) => {
  const scene = openScene(layout, task.id)!;
  const locations = stockLocations(scene.racks, layout);
  const target = locations.find(({ code }) => code === task.target)!;

  it('opens one rack bay with the things to use beside it', () => {
    expect(scene).toMatchObject({ id: task.id, name: task.name, task, building: false });
    expect(scene.racks.map(({ id }) => id)).toEqual([task.bay]);
    const tools = scene.blocks.filter(({ id }) => task.objects.some((object) => object.id === id));
    expect(tools.length).toBeGreaterThan(0);
    expect(tools.filter((tool) => boxesOverlap(tool, scene.racks[0]!.box))).toEqual([]);
    expect(Math.min(...tools.map(({ up }) => up))).toBe(0);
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

describe('shelf-restocking', () => {
  const task = TASKS.find(({ id }) => id === 'shelf-restocking')!;

  it('brings the right product, and there is room for all of it', () => {
    const { racks, equipment } = openScene(layout, task.id)!;
    const fresh = fillCartons(PRODUCTS, equipment);
    const product = productAt(task.target);
    expect(new Set(fresh.map((unit) => unit.product))).toEqual(new Set([product]));
    const target = stockLocations(racks, layout).find(({ code }) => code === task.target)!;
    const { across, deep, layers } = shelfGrid(product, target);
    expect(fresh.length + task.stock).toBeLessThanOrEqual(across * deep * layers);
  });
});
