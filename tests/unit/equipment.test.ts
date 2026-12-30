import { Box3, type BufferGeometry, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { rackEquipment, stockLocations, type Equipment } from '../../src/layout/equipment.ts';
import { frontOf } from '../../src/layout/front.ts';
import { boxContains, boxesOverlap, rectsOverlap } from '../../src/layout/geometry.ts';
import { emptied, openScene } from '../../src/layout/open-scene.ts';
import { LABEL_SIZE, rackBays, shelfLocations } from '../../src/layout/racks.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { allNodes, buildTree } from '../../src/layout/tree.ts';
import type { Box, Layout, PlacedObject } from '../../src/layout/types.ts';
import { cartonPrint } from '../../src/products/carton-art.ts';
import { productById, PRODUCTS, titleOf } from '../../src/products/catalogue.ts';
import { wholeOf } from '../../src/parcels/loads.ts';
import { BIN_LIP, equipmentGrasps } from '../../src/products/handling.ts';
import { createEquipmentModel } from '../../src/world/equipment-models.ts';
import { printOf } from '../../src/world/equipment.ts';
import { standsOn } from './stacks.ts';

const { racks, types } = layout;
const bays = rackBays(allNodes(buildTree(layout)));
const locations = new Map(bays.flatMap((bay) => shelfLocations(bay, racks)).map((location) => [location.code, location]));
const store = openScene(layout)!;
const { equipment } = store;
const ofType = (...names: string[]) => equipment.filter(({ type }) => names.includes(type));
/** Everything that doesn't belong to a rack or lie in the truck. */
const loose = equipment.filter(({ place, parcel }) => !place && !parcel);

/** Whether a point on the floor plan is under or above something, however it is turned. */
function covers({ x, y, turn, size }: Equipment, point: { x: number; y: number }): boolean {
  const [dx, dy] = [point.x - x, point.y - y];
  const across = dx * Math.cos(turn) - dy * Math.sin(turn);
  const along = dx * Math.sin(turn) + dy * Math.cos(turn);
  return Math.abs(across) <= size.width / 2 && Math.abs(along) <= size.depth / 2;
}

/** Points spread evenly over the underside of something. */
function underside({ x, y, turn, size }: Equipment): { x: number; y: number }[] {
  const steps = [-0.45, -0.27, -0.09, 0.09, 0.27, 0.45];
  return steps.flatMap((i) => steps.map((j) => {
    const [across, along] = [i * size.width, j * size.depth];
    return { x: x + across * Math.cos(turn) + along * Math.sin(turn), y: y - across * Math.sin(turn) + along * Math.cos(turn) };
  }));
}

/** The space of something that stands straight, or turned by half a circle. */
function boxOf({ x, y, up, size }: Equipment): Box {
  return { ...size, x: x - size.width / 2, y: y - size.depth / 2, up };
}

/** A copy of the layout with one thing between the racks. */
function withObject(object: PlacedObject): Layout {
  const zones = layout.zones.map((zone) => (zone.id === 'racks' ? { ...zone, objects: [object] } : zone));
  return { ...layout, zones };
}

describe('printOf', () => {
  it('gives all things of one type a print, or none, full or empty', () => {
    const { holds } = equipment.find(({ id }) => id === 'carton-1')!;
    for (const type of ['carton', 'small-carton', 'open-carton', 'crate', 'stool', 'pallet']) {
      const { holds: _, ...empty } = ofType(type)[0]!;
      expect(printOf(empty) === undefined, type).toBe(printOf({ ...empty, holds }) === undefined);
    }
  });
});

describe('open cartons', () => {
  const carton: PlacedObject = { id: 'box', type: 'open-carton', x: 5, y: 1, holds: { product: 'glucose-biscuits', count: 16 } };

  it('have to stand straight when there is something in them', () => {
    expect(() => buildTree(withObject(carton))).not.toThrow();
    expect(() => buildTree(withObject({ ...carton, turn: 5 }))).toThrow('"box" is open and turned');
    expect(() => buildTree(withObject({ id: 'box', type: 'open-carton', x: 5, y: 1, turn: 5 }))).not.toThrow();
    expect(() => buildTree(withObject({ ...carton, type: 'carton', turn: 5 }))).not.toThrow();
  });
});

describe('trays', () => {
  const trays = ofType('cardboard-tray');

  it('gives every location in the chosen bays its own tray, which fits on the shelf', () => {
    expect(trays).toHaveLength(racks.trays['cardboard-tray']!.length * 18);
    for (const tray of trays) {
      expect(boxContains(locations.get(tray.place!)!.space, boxOf(tray)), tray.id).toBe(true);
    }
  });

  it('leaves the hollow part of the tray for products', () => {
    const free = new Map(stockLocations(store, layout).map((location) => [location.code, location.space]));
    for (const tray of trays) {
      const box = boxOf(tray);
      const space = free.get(tray.place!)!;
      expect(rectsOverlap(box, space), tray.id).toBe(true);
      expect(space.x, tray.id).toBeGreaterThan(box.x);
      expect(space.x + space.width, tray.id).toBeLessThan(box.x + box.width);
      expect(space.y, tray.id).toBeGreaterThan(box.y);
      expect(space.y + space.depth, tray.id).toBeLessThan(box.y + box.depth);
      expect(space.up, tray.id).toBeGreaterThan(box.up);
      // The room above ends at the next shelf, with or without a tray.
      const shelf = locations.get(tray.place!)!.space;
      expect(space.up + space.height, tray.id).toBeCloseTo(shelf.up + shelf.height, 5);
    }
  });
});

describe('blue bins', () => {
  const bins = ofType('blue-bin');
  const free = new Map(stockLocations(store, layout).map((location) => [location.code, location.space]));

  it('fit on their shelves, whichever way the rack faces, with room inside for products', () => {
    expect(bins.length).toBeGreaterThan(60);
    const facings = new Set(bins.map(({ place }) => locations.get(place!)!.facing));
    expect(facings).toEqual(new Set(['high', 'left', 'right']));
    for (const { id, place, x, y, up, size, turn } of bins) {
      const shelf = locations.get(place!)!;
      const sideways = shelf.facing === 'left' || shelf.facing === 'right';
      const [width, depth] = sideways ? [size.depth, size.width] : [size.width, size.depth];
      const box = { x: x - width / 2, y: y - depth / 2, up, width, depth, height: size.height };
      expect(boxContains(shelf.space, box), id).toBe(true);
      expect(turn, id).toBeCloseTo(frontOf(shelf.space, shelf.facing).turn);
      const space = free.get(place!)!;
      expect(boxContains({ ...box, height: shelf.space.height }, space), id).toBe(true);
      expect(space.width * space.depth, id).toBeGreaterThan(box.width * box.depth * 0.8);
    }
  });

  it('have a low front to reach over, and a name on some of them', () => {
    const model = createEquipmentModel('blue-bin', types['blue-bin']!, true);
    const { position } = model.attributes;
    const heights = Array.from({ length: position!.count }, (_, i) => i).filter((i) => position!.getZ(i) > types['blue-bin']!.size.depth / 2 - 0.001);
    expect(Math.max(...heights.map((i) => position!.getY(i)))).toBeCloseTo(BIN_LIP);
    const prints = new Set(bins.map((bin) => printOf(bin)?.key));
    expect(prints.size).toBeGreaterThan(10);
  });
});

describe('name strips', () => {
  const strips = ofType('name-strip');

  it('hang next to the label of every place in the produce room, without covering any label', () => {
    const named = [...locations.values()].filter(({ bay }) => bay.startsWith('FV-'));
    expect(strips.map(({ place }) => place).toSorted()).toEqual(named.map(({ code }) => code).toSorted());
    for (const strip of strips) {
      const { label, facing, bay } = locations.get(strip.place!)!;
      const beside = named.filter((other) => other.bay === bay && Math.abs(other.label.up - label.up) < 0.01);
      const front = frontOf(bays.find(({ id }) => id === bay)!.box, facing);
      const along = ({ x, y }: { x: number; y: number }): number => {
        const corner = front.at(0, 0);
        return Math.hypot(x - corner.x, y - corner.y);
      };
      for (const other of beside) {
        expect(Math.abs(along(other.label) - along(strip)), strip.id).toBeGreaterThan((LABEL_SIZE.width + strip.size.width) / 2);
      }
    }
  });

  it('never hang quite straight', () => {
    const tips = strips.map(({ rotation }) => Math.hypot(rotation!.x, rotation!.y));
    expect(new Set(tips).size).toBe(strips.length);
    expect(Math.max(...tips)).toBeLessThan(0.03);
  });
});

describe('waiting cartons', () => {
  it('stand on a shelf, in places that no product uses', () => {
    const waiting = equipment.filter(({ holds, place }) => holds && place);
    expect(waiting.map(({ place }) => place).sort()).toEqual(Object.keys(racks.backstock).sort());
    const used = new Set(PRODUCTS.flatMap((product) => product.locations));
    const stocked = new Set(stockLocations(store, layout).map(({ code }) => code));
    for (const carton of waiting) {
      expect(boxContains(locations.get(carton.place!)!.space, boxOf(carton)), carton.id).toBe(true);
      expect(used.has(carton.place!), carton.id).toBe(false);
      expect(stocked.has(carton.place!), carton.id).toBe(false);
    }
  });

  it('have room for what they hold', () => {
    const cartons = equipment.filter(({ holds }) => holds);
    expect(cartons.length).toBeGreaterThan(10);
    for (const { id, holds, size } of cartons) {
      const { width, depth, height } = productById(holds!.product).size;
      const share = (holds!.count * width * depth * height) / (size.width * size.depth * size.height);
      expect(share, id).toBeLessThan(0.95);
    }
  });
});

describe('signs', () => {
  const signs = ofType('paper-sign');

  it('hang on every bay, and say what is there', () => {
    expect(signs.map(({ place }) => place)).toEqual(bays.map(({ id }) => id).filter((id) => id.startsWith('A')));
    const titles = new Set([...PRODUCTS.map(({ category }) => category), 'Best sellers']);
    for (const { place } of signs) expect(titles, place).toContain(titleOf(place!));
    expect(titleOf('A1-006')).toBe('Dal and pulses');
    // Mostly atta and besan, with a little rice and dal.
    expect(titleOf('A1-008')).toBe('Atta and flour');
    // A bit of everything that sells well.
    expect(titleOf('A2-020')).toBe('Best sellers');
    expect(titleOf('A9-001')).toBe('Empty');
  });

  it('hang in front of the shelf without covering a label', () => {
    for (const sign of signs) {
      const box = boxOf(sign);
      const bay = bays.find(({ id }) => id === sign.place)!;
      expect(rectsOverlap(box, bay.box), sign.id).toBe(false);
      const labels = shelfLocations(bay, racks).map(({ label }) => ({
        ...{ x: label.x - LABEL_SIZE.width / 2, width: LABEL_SIZE.width, y: box.y, depth: box.depth },
        ...{ up: label.up - LABEL_SIZE.height / 2, height: LABEL_SIZE.height },
      }));
      expect(labels.filter((label) => boxesOverlap(label, box)), sign.id).toEqual([]);
      // Towards the aisle, like the bay itself.
      expect(Math.cos(sign.turn), sign.id).toBeCloseTo(bay.facing === 'high' ? 1 : -1);
    }
  });
});

describe('loose things', () => {
  // Bags in pigeonholes have tests of their own.
  const standing = loose.filter(({ type, pigeonhole }) => !types[type]!.hangs && !pigeonhole);

  it('stand on the floor, or squarely on something that can carry them', () => {
    const loads = new Map<string, number>();
    for (const item of standing.toSorted((a, b) => b.up - a.up)) {
      if (item.up === 0) continue;
      const below = standing.filter((other) => other !== item && standsOn(item, other));
      const spots = underside(item);
      const shares = below.map((other) => ({ other, share: spots.filter((spot) => covers(other, spot)).length / spots.length }));
      // Cartons may stick out over the edge of a pallet a little.
      expect(shares.reduce((sum, { share }) => sum + share, 0), item.id).toBeGreaterThan(0.8);
      expect(shares.some(({ other }) => covers(other, item)), item.id).toBe(true);
      const weight = (loads.get(item.id) ?? 0) + wholeOf(item).weight;
      for (const { other, share } of shares) if (share > 0) loads.set(other.id, (loads.get(other.id) ?? 0) + weight * share);
    }
    expect(loads.size).toBeGreaterThan(20);
    for (const [id, load] of loads) {
      const { handling } = loose.find((item) => item.id === id)!;
      expect(load, id).toBeLessThanOrEqual(handling.carries);
    }
  });

  it('take up more space when they are turned', () => {
    const box = (turn: number) =>
      allNodes(buildTree(withObject({ id: 'test', type: 'crate', x: 1, y: 1, turn }))).find(({ id }) => id === 'test')!.box;
    expect(box(180)).toMatchObject({ width: expect.closeTo(0.4), depth: expect.closeTo(0.6) });
    // Lying across, around the same middle.
    expect(box(90)).toMatchObject({ width: expect.closeTo(0.6), depth: expect.closeTo(0.4) });
    expect(box(90).x + 0.3).toBeCloseTo(box(0).x + 0.2);
    expect(box(45).width).toBeCloseTo((0.4 + 0.6) / Math.SQRT2);
  });

  it('can only have contents when they stand straight', () => {
    const contents = [{ id: 'box', type: 'small-carton', x: 0, y: 0 }];
    const full = (turn: number) => () => buildTree(withObject({ id: 'full-crate', type: 'crate', x: 1, y: 1, turn, contents }));
    expect(full(0)).not.toThrow();
    expect(full(5)).toThrow('full-crate');
  });

  it('are drawn with their own model instead of a block, but still stop the walker', () => {
    const { objects, blocks } = openScene(layout)!;
    const ids = new Set(loose.map(({ id }) => id));
    expect(ids.has('empty-crate-3')).toBe(true);
    expect(objects.filter(({ id }) => ids.has(id))).toEqual([]);
    const solid = new Set(blocks.map(({ id }) => id));
    expect([...ids].filter((id) => !solid.has(id))).toEqual([]);
    expect(emptied(openScene(layout)!).equipment).toEqual([]);
  });

  it('move along with a bay that is opened by itself', () => {
    const bay = bays.find(({ id }) => id === 'A1-016')!;
    const own = rackEquipment([bay], layout);
    const { equipment: moved } = openScene(layout, 'A1-016')!;
    expect(moved.map(({ id }) => id)).toEqual(own.map(({ id }) => id));
    moved.forEach((item, index) => {
      expect(item.x, item.id).toBeCloseTo(own[index]!.x - bay.box.x);
      expect(item.y, item.id).toBeCloseTo(own[index]!.y - bay.box.y);
      expect(item.up, item.id).toBeCloseTo(own[index]!.up);
    });
  });
});

describe('equipment models', () => {
  const movable = Object.entries(types).filter(([, type]) => type.handling);
  const measure = (model: BufferGeometry): Box3 => new Box3().setFromBufferAttribute(model.attributes.position as never);

  it.each(movable)('%s is as large as its type says, and stands on the floor', (name, type) => {
    for (const detailed of [true, false]) {
      const box = measure(createEquipmentModel(name, type, detailed));
      const size = box.getSize(new Vector3());
      expect(box.min.y).toBeCloseTo(0, 3);
      expect(size.y).toBeCloseTo(type.size.height, 3);
      // The flaps of an open carton hang out, and paper curls.
      const more = ['open-carton', 'open-small-carton'].includes(name) ? 0.2 : ['paper-sign', 'name-strip'].includes(name) ? 0.02 : 0.0001;
      for (const [real, wanted] of [[size.x, type.size.width], [size.z, type.size.depth]] as const) {
        expect(real).toBeGreaterThan(wanted - 0.001);
        expect(real).toBeLessThan(wanted + more);
      }
    }
  });

  it('are hollow where products go', () => {
    for (const name of ['crate', 'open-carton', 'open-small-carton', 'milk-crate', 'open-insulated-box', 'cardboard-tray', 'blue-bin']) {
      const { size, inside } = types[name]!;
      const model = createEquipmentModel(name, types[name]!, true);
      const { position } = model.index ? model.toNonIndexed().attributes : model.attributes;
      const [halfWidth, halfDepth] = [size.width / 2 - inside!.x, size.depth / 2 - inside!.y];
      // The middle of every triangle, because a floor has its corners in the walls.
      const middles = Array.from({ length: position!.count / 3 }, (_, i) =>
        [0, 1, 2].reduce((sum, j) => sum.add(new Vector3().fromBufferAttribute(position!, i * 3 + j).divideScalar(3)), new Vector3()),
      );
      const inTheWay = middles.filter(
        ({ x, y, z }) => Math.abs(x) < halfWidth - 0.001 && Math.abs(z) < halfDepth - 0.001 && y > inside!.up + 0.001,
      );
      expect(inTheWay, name).toEqual([]);
    }
  });

  it('show a sign the right way up, and its print in the right shape', () => {
    const { width, height } = types['paper-sign']!.size;
    const { position, uv } = createEquipmentModel('paper-sign', types['paper-sign']!, true).attributes;
    for (let i = 0; i < position!.count; i++) {
      // Prints start at the top left, and are as wide as the paper.
      expect(uv!.getX(i)).toBeCloseTo(position!.getX(i) / width + 0.5);
      expect(uv!.getY(i)).toBeCloseTo((height - position!.getY(i)) / width);
    }
  });

  it('refuse a type without a model', () => {
    expect(() => createEquipmentModel('truck', types.truck!, true)).toThrow('truck');
  });

  it('have a print with room for every side of a carton', () => {
    for (const name of ['carton', 'small-carton', 'open-carton']) {
      const { size } = types[name]!;
      const panels = Object.values(cartonPrint(size));
      for (const panel of panels) {
        expect(panel.x + panel.width, name).toBeLessThanOrEqual(1.000001);
        expect(panel.y + panel.height, name).toBeLessThanOrEqual(1.000001);
        const flat = ({ x, y, width, height }: typeof panel) => ({ x, y, width, depth: height });
        expect(panels.filter((other) => other !== panel && rectsOverlap(flat(other), flat(panel))), name).toEqual([]);
      }
    }
  });
});

describe('equipmentGrasps', () => {
  it('finds a way to hold everything, on the thing itself', () => {
    for (const item of equipment) {
      const grasps = equipmentGrasps(item);
      expect(grasps.length, item.id).toBeGreaterThan(0);
      for (const { way, point, opening = 0, lengthways } of grasps) {
        expect(point.up, item.id).toBeGreaterThanOrEqual(0);
        expect(point.up, item.id).toBeLessThanOrEqual(item.size.height);
        expect(Math.abs(point.y), item.id).toBeLessThanOrEqual(item.size.depth / 2);
        expect(opening, item.id).toBeLessThanOrEqual(lengthways ? item.size.depth : item.size.width);
        if (way === 'two hands') expect(opening, item.id).toBeGreaterThan(0.2);
      }
    }
  });

  it('weighs a carton with everything in it', () => {
    const carton = equipment.find(({ id }) => id === 'carton-1')!;
    expect(wholeOf(carton).weight).toBeCloseTo(0.55 + 20 * productById('toor-dal').weight);
    expect(wholeOf(equipment.find(({ id }) => id === 'stool-1')!).weight).toBeCloseTo(0.95);
  });
});
