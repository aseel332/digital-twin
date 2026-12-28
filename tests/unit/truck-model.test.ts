import { type BufferGeometry, Box3, BoxGeometry, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Raycaster, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { expandRect, boxContains } from '../../src/layout/geometry.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { crooked } from '../../src/layout/rotation.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { cabOf, type Truck } from '../../src/layout/truck.ts';
import { deliveredUnits } from '../../src/parcels/loads.ts';
import { PARCEL_SORTS, sortOf } from '../../src/parcels/parcels.ts';
import { usualLoad } from '../../src/parcels/truck.ts';
import { COLOUR_CHART, colourPanel } from '../../src/products/colour-chart.ts';
import { productById } from '../../src/products/catalogue.ts';
import { createOutline, mark, outlineOf } from '../../src/world/outline.ts';
import { truckParts } from '../../src/world/truck.ts';

const [truck] = openScene(layout, 'truck')!.trucks as [Truck];
const { box, inside } = truck;
const boundsOf = (models: Iterable<BufferGeometry>): Box3 => {
  const bounds = new Box3();
  for (const model of models) bounds.union(new Box3().setFromBufferAttribute(model.attributes.position as never));
  return bounds;
};

describe.each([['detailed', true], ['simple', false]] as const)('a %s truck', (_, detailed) => {
  const parts = truckParts(truck, detailed);
  const bounds = boundsOf(parts.values());

  it('is as big as the truck in the layout, and stands on the ground', () => {
    expect(bounds.min.y).toBeGreaterThan(-0.001);
    expect(bounds.min.y).toBeLessThan(0.02);
    expect(bounds.max.y).toBeCloseTo(box.up + box.height, 1);
    // From the front bumper to the hinges at the back.
    const cab = cabOf(truck);
    expect(bounds.min.x).toBeGreaterThan(cab.x - 0.1);
    expect(bounds.min.x).toBeLessThan(cab.x);
    expect(bounds.max.x).toBeGreaterThanOrEqual(box.x + box.width);
    expect(bounds.max.x).toBeLessThan(box.x + box.width + 0.03);
    // The doors are folded back against its sides, and the mirrors stick out.
    expect(bounds.min.z).toBeGreaterThan(box.y - 0.2);
    expect(bounds.max.z).toBeLessThan(box.y + box.depth + 0.2);
  });

  it('has nothing where the load goes, and is open at the back', () => {
    const room = new Box3(
      new Vector3(inside.x + 0.002, inside.up + 0.002, inside.y + 0.002),
      new Vector3(inside.x + inside.width + 1, inside.up + inside.height - 0.002, inside.y + inside.depth - 0.002),
    );
    const position = [...parts.values()].flatMap((model) => [...(model.attributes.position!.array as Float32Array)]);
    const triangle = new Box3();
    let within = 0;
    for (let i = 0; i < position.length; i += 9) {
      triangle.setFromArray(position.slice(i, i + 9));
      if (triangle.intersectsBox(room)) within++;
    }
    expect(within).toBe(0);
  });

  it('has solid walls all around the load', () => {
    const meshes = [...parts.values()].map((model) => new Mesh(model, new MeshBasicMaterial({ side: DoubleSide })));
    const middle = new Vector3(inside.x + inside.width / 2, inside.up + inside.height / 2, inside.y + inside.depth / 2);
    const hit = (x: number, y: number, z: number): number | undefined => new Raycaster(middle, new Vector3(x, y, z)).intersectObjects(meshes)[0]?.distance;
    expect(hit(-1, 0, 0)).toBeCloseTo(inside.width / 2, 2);
    expect(hit(0, 0, 1)).toBeCloseTo(inside.depth / 2, 2);
    expect(hit(0, 0, -1)).toBeCloseTo(inside.depth / 2, 2);
    expect(hit(0, 1, 0)).toBeCloseTo(inside.height / 2, 2);
    expect(hit(0, -1, 0)).toBeCloseTo(inside.height / 2, 2);
    expect(hit(1, 0, 0)).toBeUndefined();
  });

  it('has smooth, whole models, with fewer triangles when it is simple', () => {
    const triangles = [...parts.values()].reduce((sum, model) => sum + model.attributes.position!.count / 3, 0);
    for (const [finish, model] of parts) {
      const { array } = model.attributes.normal!;
      for (let i = 0; i < array.length; i += 3) {
        if (Math.abs(Math.hypot(array[i]!, array[i + 1]!, array[i + 2]!) - 1) > 0.01) throw new Error(`A normal of ${finish} is not one long`);
      }
    }
    expect(triangles).toBeLessThan(detailed ? 6000 : 3500);
  });
});

describe('the truck in the store', () => {
  const { box, inside, ...rest } = openScene(layout, 'store')!.trucks[0]!;
  it('stands outside, with its open back at the shutter', () => {
    const wall = layout.walls.find(({ outer, x, depth }) => outer && x <= 0 && depth > 5)!;
    expect(box.x + box.width).toBeLessThanOrEqual(wall.x + 0.001);
    const shutter = wall.openings!.find(({ from, to }) => from < box.y + box.depth / 2 && to > box.y + box.depth / 2)!;
    expect(shutter.from).toBeLessThan(inside.y);
    expect(shutter.to).toBeGreaterThan(inside.y + inside.depth);
    const site = { ...layout.site, up: 0, height: 10 };
    expect(boxContains(site, { ...cabOf({ ...rest, box, inside }) })).toBe(true);
    // Every parcel can be carried through, whichever way it is held.
    for (const [name, { type, product }] of Object.entries(PARCEL_SORTS)) {
      const { width, depth, height } = type ? layout.types[type]!.size : productById(product!).size;
      const [, middle, longest] = [width, depth, height].toSorted((a, b) => a - b) as [number, number, number];
      expect(middle, name).toBeLessThan(shutter.to - shutter.from);
      expect(longest, name).toBeLessThan(shutter.height);
    }
  });

  it('carries the load of the layout, unless another is chosen', () => {
    expect(usualLoad(layout)).toBe('mixed');
    const inStore = (load?: { pattern?: string; seed: number }) => openScene(layout, 'store', load)!.equipment.flatMap(({ parcel }) => (parcel && !parcel.trolley ? parcel : []));
    expect(inStore()).toEqual(inStore({ pattern: 'mixed', seed: 1 }));
    expect(inStore({ seed: 2 })).not.toEqual(inStore());
    expect(new Set(inStore({ pattern: 'tidy', seed: 1 }).map(({ sort }) => sort))).toEqual(new Set(['crate']));
    const floor = expandRect(inside, 0.05);
    for (const { id, place } of inStore()) expect(place.x > floor.x && place.x < floor.x + floor.width, id).toBe(true);
  });
});

describe('outlines', () => {
  it('fit around a thing, however it lies', () => {
    const rotation = crooked(0.6, 1.1);
    const sack = deliveredUnits(openScene(layout, 'truck')!, layout.types).find(({ parcel }) => parcel?.sort === 'rice-sack')!;
    const item = { ...sack, x: 2, y: 3, up: 0.5, rotation };
    const model = new BoxGeometry(0.4, 0.2, 0.6).translate(0.1, 0.1, 0);
    const outline = outlineOf(item, model);
    outline.updateMatrix();
    const inverse = new Matrix4().copy(outline.matrix).invert();
    // Every corner of the thing is just inside the corners of its outline.
    const { position } = model.attributes;
    const own = new Matrix4().compose(new Vector3(2, 0.5, 3), new Quaternion(rotation.x, rotation.up, rotation.y, rotation.w), new Vector3(1, 1, 1));
    const half = new Box3().setFromBufferAttribute(outline.geometry.attributes.position as never).max;
    const scale = item.packet ? item.packet.scale : undefined;
    for (let i = 0; i < position!.count; i++) {
      const corner = new Vector3().fromBufferAttribute(position as never, i);
      if (scale) corner.multiply(new Vector3(scale.width, scale.height, scale.depth));
      corner.applyMatrix4(own).applyMatrix4(inverse);
      for (const axis of ['x', 'y', 'z'] as const) expect(half[axis] - Math.abs(corner[axis])).toBeCloseTo(0.003, 4);
    }
  });

  it('show through everything when they mark a target', () => {
    const outline = mark(createOutline(new Vector3(1, 1, 1)));
    expect((outline.material as MeshBasicMaterial).depthTest).toBe(false);
    expect(outline.renderOrder).toBeGreaterThan(0);
  });
});

describe('colourPanel', () => {
  it('has a place of its own for every colour', () => {
    const names = Object.keys(COLOUR_CHART) as (keyof typeof COLOUR_CHART)[];
    const places = names.map(colourPanel);
    expect(new Set(places.map(({ x, y }) => `${x} ${y}`)).size).toBe(names.length);
    for (const { x, y } of places) expect(Math.min(x, y) > 0 && Math.max(x, y) < 1).toBe(true);
    expect(sortOf('buckets').type).toBe('bucket-stack');
  });
});
