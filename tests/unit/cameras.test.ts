import { describe, expect, it } from 'vitest';
import { wallBlocks } from '../../src/layout/blocks.ts';
import { armEnd, inFrontOf, LENS, viewpoints } from '../../src/layout/cameras.ts';
import { ceilingAbove, tubeBox, tubeLights } from '../../src/layout/building.ts';
import { boxesOverlap, rectContains } from '../../src/layout/geometry.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { pictureOn } from '../../src/products/notice-art.ts';
import { testPen } from './test-pen.ts';

const { cctv } = layout.fittings;
const { size } = layout;
const views = viewpoints(layout);
const ofCctv = views.filter(({ id }) => id.startsWith('cctv-'));
const isIndoors = ({ x, y }: { x: number; y: number }): boolean => rectContains({ x: 0, y: 0, ...size }, x, y);

describe('viewpoints', () => {
  it('are the fixed views, and one for every security camera', () => {
    expect(views).toHaveLength(layout.cameras.length + cctv.length);
    expect(new Set(views.map(({ id }) => id)).size).toBe(views.length);
    expect(new Set(views.map(({ name }) => name)).size).toBe(views.length);
    expect(ofCctv.map(({ name }) => name)).toEqual(cctv.map(({ name }) => `${name} CCTV`));
  });

  it('look out of the front of each security camera, past its own lens', () => {
    cctv.forEach((camera, i) => {
      const { from, to } = ofCctv[i]!;
      const [out, whole] = [camera, camera.lookAt].map((other) => Math.hypot(from.x - other.x, from.y - other.y, from.up - other.up));
      expect(out, camera.id).toBeGreaterThan(LENS);
      expect(out, camera.id).toBeLessThan(LENS + 0.05);
      expect(whole, camera.id).toBeGreaterThan(1);
      expect(to).toEqual(camera.lookAt);
    });
  });

  it('see down the aisles, below the lamps', () => {
    const lamps = tubeLights(layout).map((tube) => tubeBox(tube));
    for (const { id, from, to } of ofCctv.filter(({ id }) => id.includes('aisle'))) {
      // Whatever hangs close in front of the middle of the picture would hide the whole aisle.
      for (let share = 0; share < 0.5; share += 0.01) {
        const at = { x: from.x + (to.x - from.x) * share, y: from.y, up: from.up + (to.up - from.up) * share };
        const around = { x: at.x - 0.05, y: at.y - 0.05, up: at.up - 0.05, width: 0.1, depth: 0.1, height: 0.1 };
        expect(lamps.some((lamp) => boxesOverlap(lamp, around)), id).toBe(false);
      }
    }
  });

  it('are not inside anything', () => {
    const solid = [...openScene(layout)!.blocks, ...layout.walls.flatMap((wall) => wallBlocks(wall, size.height))];
    for (const { id, from } of ofCctv) {
      const eye = { x: from.x - 0.05, y: from.y - 0.05, up: from.up - 0.05, width: 0.1, depth: 0.1, height: 0.1 };
      expect(solid.filter((block) => boxesOverlap(block, eye)), id).toEqual([]);
    }
  });
});

describe('security cameras', () => {
  it('watch the truck yard and the street as well as the store', () => {
    expect(cctv.filter((camera) => !isIndoors(camera)).map(({ id }) => id)).toEqual(['cctv-yard', 'cctv-front']);
  });

  it('hang from the ceiling above them, or outside from the wall behind them', () => {
    for (const camera of cctv) {
      const end = armEnd(layout, camera);
      const long = Math.hypot(end.x - camera.x, end.y - camera.y, end.up - camera.up);
      expect(long, camera.id).toBeGreaterThan(0.1);
      expect(long, camera.id).toBeLessThan(0.9);
      if (isIndoors(camera)) expect(end).toEqual({ x: camera.x, y: camera.y, up: ceilingAbove(layout, camera) });
      else expect([0, size.width]).toContain(end.x);
    }
  });

  it('are measured along the direction that they look in', () => {
    const camera = { id: 'a', name: 'A', x: 1, y: 2, up: 3, lookAt: { x: 1, y: 6, up: 0 } };
    expect(inFrontOf(camera, 5)).toEqual({ x: 1, y: 6, up: 0 });
    expect(inFrontOf(camera, -5)).toEqual({ x: 1, y: -2, up: 6 });
  });

  it('are all on the screen in the staff room', () => {
    const { pen, words } = testPen();
    pictureOn('cctv-screen')!.draw(pen, 1024);
    for (const { name } of cctv) expect(words.filter((word) => word === `${name.toUpperCase()} 18:42`), name).toHaveLength(1);
  });
});
