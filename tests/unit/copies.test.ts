import { BoxGeometry, type InstancedBufferAttribute, type InstancedBufferGeometry, type Mesh, Raycaster, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { Equipment } from '../../src/layout/equipment.ts';
import { pilesOf, productById, PRODUCTS } from '../../src/products/catalogue.ts';
import type { Unit } from '../../src/products/stock.ts';
import { Copies, itemMatrix, levelAt, LEVELS_FROM, plainMaterial, stretchOf } from '../../src/world/copies.ts';
import { createPackModel } from '../../src/world/product-model.ts';

const unitAt = (id: string, x: number, more: Partial<Unit> = {}): Unit => ({
  ...{ id, product: PRODUCTS[0]!, location: 'L0', x, y: 3, up: 1, turn: 0, on: [] },
  ...more,
});

describe('itemMatrix', () => {
  it('moves a unit to its place, turns its front and gives it its own size', () => {
    const matrix = itemMatrix(unitAt('a', 2, { turn: Math.PI / 2 }));
    // The front of the model, a quarter turned, looks towards higher x.
    const front = new Vector3(0, 0, 0.5).applyMatrix4(matrix);
    expect(front.x).toBeCloseTo(2 + PRODUCTS[0]!.size.depth / 2);
    expect(front.y).toBeCloseTo(1);
    expect(front.z).toBeCloseTo(3);
    expect(new Vector3(0, 1, 0).applyMatrix4(matrix).y).toBeCloseTo(1 + PRODUCTS[0]!.size.height);
  });

  it('lays loose pieces down any way up, in their own size', () => {
    const half = Math.SQRT1_2;
    const lying = { turn: 1, piece: { scale: 1.2 }, rotation: { x: half, y: 0, up: 0, w: half } };
    const matrix = itemMatrix(unitAt('a', 2, lying));
    // Its top now points to the front, which is higher y.
    const top = new Vector3(0, 0.05, 0).applyMatrix4(matrix);
    expect(top.x).toBeCloseTo(2);
    expect(top.y).toBeCloseTo(1);
    expect(top.z).toBeCloseTo(3 + 0.05 * 1.2);
  });

  it('turns the same way with a rotation around the upwards axis as with a turn', () => {
    const [turn, corner] = [0.7, new Vector3(0.3, 0.2, 0.1)];
    const rotation = { x: 0, y: 0, up: Math.sin(turn / 2), w: Math.cos(turn / 2) };
    const [a, b] = [unitAt('a', 2, { turn }), unitAt('b', 2, { rotation })].map((unit) => corner.clone().applyMatrix4(itemMatrix(unit)));
    expect(a!.distanceTo(b!)).toBeLessThan(1e-9);
  });
});

describe('stretchOf', () => {
  it('stretches products to their size, packets a little, and other things not at all', () => {
    expect(stretchOf(unitAt('a', 0))).toEqual(PRODUCTS[0]!.size);
    const scale = { width: 0.9, depth: 1.1, height: 1 };
    const dal = productById('toor-dal');
    expect(stretchOf(unitAt('a', 0, { product: dal, packet: { model: pilesOf(dal).piles[0]![0]!, scale } }))).toBe(scale);
    expect(stretchOf({ id: 'stool', type: 'stool', size: { width: 2, depth: 2, height: 2 } } as Equipment)).toEqual({
      ...{ width: 1, depth: 1, height: 1 },
    });
  });
});

describe('levelAt', () => {
  it('uses simpler models further away, as far as there are any', () => {
    expect([0, 3.4, 3.5, 8.9, 9, 40].map((distance) => levelAt(distance, 3))).toEqual([0, 0, 1, 1, 2, 2]);
    expect([0, 5, 40].map((distance) => levelAt(distance, 1))).toEqual([0, 0, 0]);
    expect(LEVELS_FROM[0]).toBe(0);
  });

  it('never draws what is out of sight', () => {
    expect(levelAt(Infinity, 3)).toBeGreaterThan(LEVELS_FROM.length);
  });
});

describe('Copies', () => {
  // Three spots with 1, 2 and 3 units, listed in a mixed order.
  const units = [2, 0, 1, 2, 1, 2].map((spot, index) => unitAt(`${spot}/${index}`, spot * 10 + index));
  const spotOf = ({ id }: { id: string }): number => Number(id[0]);
  const copies = () =>
    new Copies('test', {
      levels: [32, 14, 8].map((sides) => createPackModel('can', sides)),
      material: plainMaterial('#ffffff', 0.5),
      items: units,
      spotOf,
      look: (item) => ({ sheet: Number(item.id.split('/')[1]), model: 5 }),
    });
  /** The x position of every copy that is drawn, for each level of detail. */
  const drawn = (of: Copies): number[][] =>
    of.children.map((child) => {
      const { geometry, visible } = child as Mesh<InstancedBufferGeometry>;
      // Hidden meshes would only load their textures when they are first seen, which makes the picture stall.
      expect(visible).toBe(true);
      return Array.from({ length: geometry.instanceCount }, (_, i) => geometry.attributes.place!.getX(i));
    });

  it('sorts items by spot, and shows everything up close to begin with', () => {
    const all = copies();
    expect(all.items.map(spotOf)).toEqual([0, 1, 1, 2, 2, 2]);
    expect(drawn(all)).toEqual([all.items.map(({ x }) => x), [], []]);
  });

  it('draws each spot with the model for its distance, or not at all', () => {
    const all = copies();
    all.show([Infinity, 1, 20]);
    expect(drawn(all)).toEqual([[12, 14], [], [20, 23, 25]]);
    all.show([4, Infinity, 5]);
    expect(drawn(all)).toEqual([[], [1, 20, 23, 25], []]);
    all.show([Infinity, Infinity, Infinity]);
    expect(drawn(all)).toEqual([[], [], []]);
  });

  it('keeps the size, turn and print of every copy with it', () => {
    const all = copies();
    all.show([Infinity, Infinity, 5]);
    const { attributes } = (all.children[1] as Mesh).geometry;
    const row = (name: string, copy: number) => [0, 1, 2, 3].map((axis) => attributes[name]!.getComponent(copy, axis));
    const { width, height, depth } = PRODUCTS[0]!.size;
    expect(row('place', 1)).toEqual([23, 1, 3, 3]);
    expect(row('stretch', 1)).toEqual([width, height, depth, 5].map(Math.fround));
    expect(row('rotation', 1)).toEqual([0, 0, 0, 1]);
  });

  it('sends a list to the graphics card only when it changes', () => {
    const all = copies();
    const version = (): number => ((all.children[1] as Mesh).geometry.attributes['place'] as InstancedBufferAttribute).version;
    const before = version();
    all.show([Infinity, Infinity, 5]);
    expect(version()).toBe(before + 1);
    all.show([Infinity, Infinity, 6]);
    expect(version()).toBe(before + 1);
  });

  it('finds the item that a ray hits, even while it is not drawn', () => {
    const all = copies();
    all.show([Infinity, Infinity, Infinity]);
    const ray = new Raycaster(new Vector3(23, 1.05, 10), new Vector3(0, 0, -1));
    const [hit] = ray.intersectObject(all);
    expect(all.items[hit!.instanceId!]!.id).toBe('2/3');
    expect(hit!.object).toBe(all);
    expect(new Raycaster(new Vector3(17, 1.05, 10), new Vector3(0, 0, -1)).intersectObject(all)).toEqual([]);
  });

  it('points at the exact shape of an item, if it has its own', () => {
    const flat = new BoxGeometry(1, 0.1, 1);
    const all = new Copies('test', { levels: [createPackModel('box', 0)], material: plainMaterial('#ffffff', 0.5), items: units, spotOf, shapeOf: () => flat });
    const { height } = PRODUCTS[0]!.size;
    const over = new Raycaster(new Vector3(23, 1 + height * 0.5, 10), new Vector3(0, 0, -1));
    expect(over.intersectObject(all)).toEqual([]);
    expect(new Raycaster(new Vector3(23, 1, 10), new Vector3(0, 0, -1)).intersectObject(all)).not.toEqual([]);
  });
});
