import { Frustum, Matrix4, PerspectiveCamera } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { stockLocations } from '../../src/layout/equipment.ts';
import { rectContains } from '../../src/layout/geometry.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { rackSurfaces } from '../../src/layout/racks.ts';
import { distanceTo, isHidden, screensFrom, type Spot } from '../../src/layout/sight.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import type { Box, Position } from '../../src/layout/types.ts';
import { containerParts, wallBlocks } from '../../src/layout/blocks.ts';
import { deliveredUnits } from '../../src/parcels/loads.ts';
import { PRODUCTS } from '../../src/products/catalogue.ts';
import { fillCartons, stockShelves, type Item } from '../../src/products/stock.ts';
import { seededRandom } from '../../src/random.ts';
import { Spots } from '../../src/world/spots.ts';

/** Whether the straight line between two points goes through a box. */
function crosses(box: Box, from: Position, to: Position): boolean {
  let [enter, leave] = [0, 1];
  for (const [axis, size] of [['x', 'width'], ['y', 'depth'], ['up', 'height']] as const) {
    const [low, high] = [box[axis] - from[axis], box[axis] + box[size] - from[axis]];
    const step = to[axis] - from[axis];
    if (step === 0) {
      if (low > 0 || high < 0) return false;
      continue;
    }
    const [first, last] = [Math.min(low / step, high / step), Math.max(low / step, high / step)];
    [enter, leave] = [Math.max(enter, first), Math.min(leave, last)];
  }
  return enter < leave;
}

describe('isHidden', () => {
  // A wall from x = 0 to 4, with things on both sides of it.
  const screens = screensFrom([{ x: 0, y: 2, up: 0, width: 4, depth: 0.1, height: 3 }]);
  const eye = { x: 2, y: 0, up: 1.6 };
  const spot = (x: number, y: number): Spot => ({ id: 'spot', box: { x, y, up: 0, width: 0.5, depth: 0.5, height: 1 } });

  it('hides what is completely behind a wall', () => {
    expect(isHidden(spot(2, 3), eye, screens)).toBe(true);
    expect(isHidden(spot(2, 1), eye, screens)).toBe(false);
  });

  it('shows what sticks out behind it, on a side or on top', () => {
    expect(isHidden(spot(9, 3), eye, screens)).toBe(false);
    const tall = { id: 'tall', box: { x: 2, y: 2.3, up: 0, width: 0.5, depth: 0.5, height: 9 } };
    expect(isHidden(tall, eye, screens)).toBe(false);
  });

  it('hides shelves that face away, which are closed at the back', () => {
    const shelf = (facing: 'low' | 'high'): Spot => ({ id: 'shelf', facing, box: { ...spot(9, 3).box, height: 2.1 } });
    expect(isHidden(shelf('low'), eye, [])).toBe(false);
    expect(isHidden(shelf('high'), eye, [])).toBe(true);
    expect(isHidden(shelf('high'), { ...eye, y: 9 }, [])).toBe(false);
    // From above, the top shelf can be seen over its back.
    expect(isHidden(shelf('high'), { ...eye, up: 2.5 }, [])).toBe(false);
  });
});

describe('distanceTo', () => {
  it('measures to the nearest part of a box', () => {
    const spot: Spot = { id: 'spot', box: { x: 1, y: 1, up: 0, width: 1, depth: 1, height: 2 } };
    expect(distanceTo(spot, { x: 1.5, y: 1.5, up: 1 })).toBe(0);
    expect(distanceTo(spot, { x: 5, y: 1.5, up: 1 })).toBe(3);
    expect(distanceTo(spot, { x: 5, y: 6, up: 1 })).toBe(5);
  });
});

describe('Spots', () => {
  const open = openScene(layout)!;
  const spots = new Spots(open, layout);
  const items: Item[] = [
    ...stockShelves(PRODUCTS, stockLocations(open, layout), 1),
    ...fillCartons(PRODUCTS, open.equipment),
    ...deliveredUnits(open, layout.types),
    ...open.equipment,
  ];
  const solid = [
    ...layout.walls.flatMap((wall) => wallBlocks(wall, layout.size.height)),
    ...rackSurfaces(open.racks),
    ...open.trucks.flatMap(({ box, inside }) => containerParts(box, inside)),
  ];
  const middleOf = (item: Item): Position => ({ x: item.x, y: item.y, up: item.up + 0.05 });

  it('has a spot for every item', () => {
    for (const item of items) expect(spots.numberOf(item), item.id).toBeGreaterThanOrEqual(0);
    expect(() => spots.numberOf({ ...open.equipment[0]!, id: 'lost', place: undefined })).toThrow('lost');
  });

  it('hides most of the store from someone in an aisle, but nothing that they can see', () => {
    const random = seededRandom('eyes');
    const bySpot = [...Map.groupBy(items, spots.numberOf)];
    for (let i = 0; i < 80; i++) {
      const eye = { x: 26 * random(), y: 15 * random(), up: 0.3 + 2.2 * random() };
      // Nobody can stand inside a rack.
      if (open.racks.some(({ box }) => rectContains(box, eye.x, eye.y))) continue;
      const distances = spots.distancesFrom(eye);
      for (const [spot, own] of bySpot) {
        if (distances[spot]! < Infinity) continue;
        // A few of the items there, chosen anew each time.
        for (let j = 0; j < 3; j++) {
          const item = own[Math.floor(random() * own.length)]!;
          const inTheWay = solid.some((box) => crosses(box, eye, middleOf(item)));
          expect(inTheWay, `${item.id} from ${JSON.stringify(eye)}`).toBe(true);
        }
      }
    }
    // The receiving area and the truck can be seen from the first aisle. From the others, the wall is in the way.
    const inTruck = ({ parcel }: Item): boolean => parcel !== undefined && !parcel.trolley;
    const parcels = new Set(items.filter(inTruck).map(spots.numberOf));
    // What lies in an open crate in the truck has the same spot as the crate.
    const inStore = new Set(items.map(spots.numberOf).filter((spot) => !parcels.has(spot)));
    const hidden = (y: number) => spots.distancesFrom({ x: 5.1, y, up: 1.6 }).reduce(
      (count, distance, spot) => (distance < Infinity ? count : inStore.has(spot) ? { ...count, store: count.store + 1 } : { ...count, truck: count.truck + 1 }),
      { store: 0, truck: 0 },
    );
    expect(hidden(6.9).store).toBeGreaterThan(inStore.size * 0.4);
    expect(hidden(13.8).store).toBeGreaterThan(inStore.size * 0.6);
    expect(hidden(6.9).truck).toBeLessThan(parcels.size / 2);
    expect(hidden(13.8).truck).toBeGreaterThan(parcels.size * 0.7);
  });

  it('leaves out everything behind the camera', () => {
    const camera = new PerspectiveCamera(60, 16 / 9, 0.05, 100);
    camera.position.set(12, 1.6, 6.95);
    camera.lookAt(18, 1.6, 6.95);
    camera.updateMatrixWorld();
    const view = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const eye = { x: 12, y: 6.95, up: 1.6 };
    const [all, ahead] = [spots.distancesFrom(eye), spots.distancesFrom(eye, view)];
    const seen = items.filter((item) => ahead[spots.numberOf(item)]! < Infinity);
    expect(seen.length).toBeGreaterThan(100);
    expect(Math.min(...seen.map(({ x }) => x))).toBeGreaterThan(10.5);
    ahead.forEach((distance, spot) => expect([all[spot], Infinity]).toContain(distance));
  });
});
