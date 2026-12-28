import { describe, expect, it } from 'vitest';
import { doorLeaves } from '../../src/layout/building.ts';
import { boxContains } from '../../src/layout/geometry.ts';
import { emptied, openScene, placeAt, sceneChoices } from '../../src/layout/open-scene.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { TASKS } from '../../src/layout/tasks.ts';
import { allNodes, buildTree, findNode } from '../../src/layout/tree.ts';
import { PARCEL_KINDS, sortOf } from '../../src/parcels/parcels.ts';
import { isFree, obstaclesFrom } from '../../src/player/collide.ts';
import { PRODUCTS } from '../../src/products/catalogue.ts';
import { fillCartons } from '../../src/products/stock.ts';
import { startingView } from '../../src/player/viewpoint.ts';

const store = buildTree(layout);
const nodes = allNodes(store);

describe('openScene', () => {
  it('opens every zone and object by itself, with room to stand', () => {
    for (const node of nodes) {
      const scene = openScene(layout, node.id);
      expect(scene, node.id).toBeDefined();
      const { from } = startingView(scene!);
      expect(isFree(from, obstaclesFrom(scene!.blocks), scene!.area), node.id).toBe(true);
    }
  });

  it('shows only the chosen zone and the walls around it', () => {
    const scene = openScene(layout, 'packing')!;
    const tables = scene.equipment.filter(({ type }) => type === 'packing-table').map(({ id }) => id);
    expect(tables).toEqual(['packing-table-1', 'packing-table-2', 'packing-table-3', 'packing-table-4']);
    expect([...scene.racks, ...scene.trucks, ...scene.pigeonholes]).toEqual([]);

    const room = { ...scene.area, up: 0, height: layout.size.height };
    expect(scene.blocks.every((block) => boxContains(room, block))).toBe(true);
  });

  it('keeps a zone at its place on the floor plan', () => {
    expect(openScene(layout, 'freezer')!.zones[0]!.box).toMatchObject({ x: 17, y: 0 });
  });

  it('puts a single object on the floor with its contents in place', () => {
    const scene = openScene(layout, 'truck')!;
    expect(Math.min(...scene.blocks.map((block) => block.up))).toBe(0);

    const truck = findNode(store, 'truck')!;
    const [moved, inStore] = [scene, openScene(layout)!].map(({ equipment }) => equipment.find(({ id }) => id === 'crate-7')!);
    expect(moved!.x).toBeCloseTo(inStore!.x - truck.box.x);
    expect(moved!.y).toBeCloseTo(inStore!.y - truck.box.y);
    expect(moved!.up).toBeCloseTo(inStore!.up - truck.box.up);
  });

  it('gives racks their own model, but keeps them solid', () => {
    const { objects, racks, blocks } = openScene(layout)!;
    expect(racks).toHaveLength(109);
    const ids = new Set(racks.map((bay) => bay.id));
    expect(objects.filter((block) => ids.has(block.id))).toEqual([]);
    expect(blocks.filter((block) => ids.has(block.id))).toHaveLength(109);
    expect(openScene(layout, 'packing')!.racks).toEqual([]);
  });

  it('opens a rack bay with its shelves in front', () => {
    for (const facing of ['low', 'high', 'left', 'right']) {
      const { racks } = openScene(layout)!;
      const bay = racks.find((rack) => rack.facing === facing)!;
      const scene = openScene(layout, bay.id)!;
      expect(scene.racks).toHaveLength(1);
      const { box } = scene.racks[0]!;
      const { from } = startingView(scene);
      const [across, ahead] = [from.x - box.x - box.width / 2, from.y - box.y - box.depth / 2];
      const forward = { low: [0, -1], high: [0, 1], left: [-1, 0], right: [1, 0] }[facing]!;
      expect(across * forward[1]! - ahead * forward[0]!, facing).toBeCloseTo(0);
      expect(across * forward[0]! + ahead * forward[1]!, facing).toBeGreaterThan(0.45 / 2);
    }
  });

  it('takes the lid off a carton by itself, but only if what is inside can be shown', () => {
    const cartons = nodes.filter(({ type, holds }) => holds && type?.endsWith('carton'));
    const opened = cartons.map(({ id }) => {
      const { equipment } = openScene(layout, id)!;
      const [{ inside, holds }] = equipment as [(typeof equipment)[number]];
      expect(fillCartons(PRODUCTS, equipment), id).toHaveLength(inside ? holds!.count : 0);
      return inside !== undefined;
    });
    expect(new Set(opened)).toEqual(new Set([true, false]));
  });

  it('returns nothing for an unknown ID', () => {
    expect(openScene(layout, 'nowhere')).toBeUndefined();
  });
});

describe('emptied', () => {
  it('takes away everything but the building', () => {
    const { objects, racks, blocks } = emptied(openScene(layout)!);
    expect([...objects, ...racks]).toEqual([]);
    // Walls, open doors and the house next door still stop the walker.
    const building = [...[...layout.walls, ...doorLeaves(layout)].map(({ id }) => id), 'neighbour'];
    expect(new Set(blocks.map(({ id }) => id))).toEqual(new Set(building));
    expect(isFree({ x: 9, y: 5.5 }, obstaclesFrom(blocks), layout.site)).toBe(true);
    expect(isFree({ x: 4.5, y: 9 }, obstaclesFrom(blocks), layout.site)).toBe(false);
  });

  it('takes away the job too, because its things are gone', () => {
    for (const { id } of TASKS) {
      expect(openScene(layout, id)!.task, id).toBeDefined();
      expect(emptied(openScene(layout, id)!), id).not.toHaveProperty('task');
    }
  });
});

describe('sceneChoices', () => {
  it('lists the store, every zone, the truck, the loaded trolleys, a parcel of every kind and every task', () => {
    const ids = sceneChoices(layout).map((choice) => choice.id);
    const loaded: Record<string, string[]> = { 'truck-bay': ['truck'], receiving: ['trolley-1', 'trolley-2'], 'pigeonhole-wall': ['pigeonholes'] };
    const places = layout.zones.flatMap(({ id }) => [id, ...(loaded[id] ?? [])]);
    const parcels = ids.slice(1 + places.length, -TASKS.length);
    expect(ids).toEqual(['store', ...places, ...parcels, 'shelf-picking', 'shelf-restocking', 'cold-room-picking', 'truck-unloading', 'crate-unpacking', 'bagging', 'pigeonhole-drop-off']);
    expect(parcels.map((id) => sortOf(id.replace(/-\d+$/, '')).kind)).toEqual(Object.keys(PARCEL_KINDS));
    for (const id of parcels) expect(openScene(layout, id), id).toBeDefined();
    // A tidy load has only crates.
    expect(sceneChoices(layout, { pattern: 'tidy', seed: 1 })).toHaveLength(ids.length - 6);
  });
});

describe('placeAt', () => {
  it('names the zone, the corridor or outside', () => {
    const scene = openScene(layout)!;
    expect(placeAt(scene, 1, 7)).toBe('Receiving + QC');
    expect(placeAt(scene, 12, 4.5)).toBe('Corridor');
    expect(placeAt(scene, 28, 9)).toBe('Street front');
    expect(placeAt(scene, 28, 0)).toBe('Outside');
  });

  it('uses the object name when one is opened by itself', () => {
    expect(placeAt(openScene(layout, 'truck')!, 4, 1)).toBe('Truck');
  });
});
