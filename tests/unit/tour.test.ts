import { describe, expect, it } from 'vitest';
import { rectContains } from '../../src/layout/geometry.ts';
import { openScene, placeAt } from '../../src/layout/open-scene.ts';
import { pigeonholeLocations } from '../../src/layout/pigeonholes.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { buildTree, findNode } from '../../src/layout/tree.ts';
import { withLoads } from '../../src/parcels/truck.ts';
import { isFree, obstaclesFrom } from '../../src/player/collide.ts';
import { routeFinder } from '../../src/player/route.ts';
import { lengthOf, pointAlong, TOUR, Tour, type TourStop } from '../../src/player/tour.ts';
import { clearDistance } from '../../src/player/viewpoint.ts';
import { FAST_SPEED, WALK_SPEED } from '../../src/player/walk.ts';

const store = openScene(layout)!;
const obstacles = obstaclesFrom(store.blocks);
const findRoute = routeFinder(obstacles, store.area);
const FRAME = 1 / 60;

/** Lets a tour go on, and calls `each` after every frame. */
function run(tour: Tour, seconds: number, each: () => void = () => {}): void {
  for (let time = 0; time < seconds; time += FRAME) {
    tour.update(FRAME);
    each();
  }
}

describe('the tour of the store', () => {
  it('comes to every zone', () => {
    const zones = buildTree(layout).children;
    const missed = zones.filter(({ box }) => !TOUR.some(({ at, look }) => rectContains(box, at.x, at.y) || rectContains(box, look.x, look.y)));
    expect(missed.map(({ id }) => id)).toEqual([]);
    expect(new Set(TOUR.map(({ id }) => id)).size).toBe(TOUR.length);
  });

  it('starts at the truck and ends with the riders', () => {
    expect(TOUR[0]!.id).toBe('yard');
    expect(placeAt(store, TOUR.at(-1)!.at.x, TOUR.at(-1)!.at.y)).toMatch(/street/i);
  });

  it('stands where there is room, with something to see', () => {
    for (const { id, at, look, title, text } of TOUR) {
      expect(isFree(at, obstacles, store.area), id).toBe(true);
      expect(clearDistance({ from: at, to: look }, store.blocks), id).toBeGreaterThan(1.2);
      expect(title.length, id).toBeLessThan(25);
      // Short enough to read while standing there.
      expect(text.split(' ').length, id).toBeLessThan(45);
    }
  });

  it('tells the truth', () => {
    const textOf = (wanted: string): string => TOUR.find(({ id }) => id === wanted)!.text;
    expect(textOf('pigeonholes')).toContain(`${new Set(pigeonholeLocations(store.pigeonholes).map(({ code }) => code)).size} numbered places`);
    const parcels = Number(/about (\d+) parcels/.exec(textOf('yard'))![1]);
    const { children } = findNode(withLoads(layout, buildTree(layout), { seed: 1 }), 'truck')!;
    expect(Math.abs(children.length - parcels)).toBeLessThan(10);
  });

  it('can be walked, except past the truck, which fills its door', () => {
    const cuts = TOUR.slice(1).filter(({ at }, i) => !findRoute(TOUR[i]!.at, at));
    expect(cuts.map(({ id }) => id)).toEqual(['receiving']);
  });

  it('never walks through anything, jumps or turns suddenly, and ends within five minutes', () => {
    const tour = new Tour(TOUR, findRoute);
    const seen = new Set<string>();
    let [last, seconds] = [{ ...tour.position, yaw: tour.yaw }, 0];
    while ((tour.number < TOUR.length || tour.walking) && seconds < 300) {
      tour.update(FRAME);
      seconds += FRAME;
      if (tour.walking) seen.add(tour.stop.id);
      const { x, y } = tour.position;
      if (!isFree({ x, y }, obstacles, store.area)) throw new Error(`Walks into something at ${x}, ${y}`);
      if (tour.darkness < 0.9) {
        expect(Math.hypot(x - last.x, y - last.y)).toBeLessThan(WALK_SPEED * FRAME * 1.01);
        expect(Math.abs(tour.yaw - last.yaw)).toBeLessThan(0.05);
      }
      last = { x, y, yaw: tour.yaw };
    }
    expect(tour.position).toEqual(TOUR.at(-1)!.at);
    expect(seen.size).toBe(TOUR.length - 2);
    expect(seconds).toBeGreaterThan(120);
  });
});

describe('Tour', () => {
  const stop = (id: string, x: number, look: number): TourStop => ({ id, title: id, text: 'One two three', at: { x, y: 0 }, look: { x: look, y: 0, up: 1.6 } });
  const stops = [stop('a', 0, -5), stop('b', 7, 20), stop('c', 9, 20)];
  const straight = (from: { x: number; y: number }, to: { x: number; y: number }) => [from, to];
  /** Looking towards higher x is a turn of a quarter to the right. */
  const RIGHT = -Math.PI / 2;

  it('stands still to be read, then walks and looks where it goes', () => {
    const tour = new Tour(stops, straight);
    expect([tour.number, tour.count, tour.position, tour.yaw]).toEqual([1, 3, { x: 0, y: 0 }, Math.PI / 2]);
    run(tour, 3.9);
    expect(tour.position.x).toBe(0);
    run(tour, 0.2);
    // The next text is there to read on the way.
    expect([tour.number, tour.walking]).toEqual([2, true]);
    run(tour, 0.5);
    // It turns around before it walks off.
    expect(tour.position.x).toBeLessThan(0.1);
    run(tour, 4);
    expect(tour.position.x).toBeGreaterThan(2);
    expect(Math.cos(tour.yaw - RIGHT)).toBeGreaterThan(0.99);
    run(tour, 5);
    expect([tour.position, tour.walking]).toEqual([{ x: 7, y: 0 }, false]);
  });

  it('ends at the last stop', () => {
    const tour = new Tour(stops, straight);
    run(tour, 40);
    expect([tour.number, tour.walking, tour.position]).toEqual([3, false, { x: 9, y: 0 }]);
  });

  it('waits while it is paused', () => {
    const tour = new Tour(stops, straight);
    run(tour, 7);
    tour.paused = true;
    const { x } = tour.position;
    run(tour, 5);
    expect(tour.position.x).toBe(x);
    tour.paused = false;
    run(tour, 1);
    expect(tour.position.x).toBeGreaterThan(x);
  });

  it('goes straight to any stop, looking at what it is about', () => {
    const tour = new Tour(stops, straight);
    tour.jumpTo(3);
    expect([tour.stop.id, tour.position, tour.walking]).toEqual(['c', { x: 9, y: 0 }, false]);
    expect(tour.yaw).toBeCloseTo(RIGHT);
    tour.jumpTo(0);
    expect(tour.number).toBe(1);
    tour.jumpTo(9);
    expect(tour.number).toBe(3);
  });

  it('goes dark for a moment where there is no way, and moves while nobody can see it', () => {
    const tour = new Tour(stops, () => undefined);
    let darkest = 0;
    let moved = 0;
    run(tour, 4.2 + 1.4, () => {
      darkest = Math.max(darkest, tour.darkness);
      if (tour.position.x === 7 && moved === 0) moved = tour.darkness;
    });
    expect(darkest).toBeGreaterThan(0.97);
    expect(moved).toBeGreaterThan(0.95);
    expect([tour.position.x, tour.walking, tour.darkness]).toEqual([7, false, 0]);
  });

  it('does not stay dark when it is paused in the middle of that', () => {
    const tour = new Tour(stops, () => undefined);
    run(tour, 4.2 + 0.5);
    expect(tour.darkness).toBeGreaterThan(0.5);
    tour.paused = true;
    run(tour, 20);
    expect([tour.number, tour.position.x, tour.darkness]).toEqual([2, 7, 0]);
  });

  it('does not jump ahead after the page was asleep', () => {
    const tour = new Tour(stops, straight);
    run(tour, 6);
    const { x } = tour.position;
    tour.update(60);
    expect(tour.position.x - x).toBeLessThan(FAST_SPEED * 0.1);
  });
});

describe('pointAlong', () => {
  const corner = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }];

  it('follows every part of a route and stops at its end', () => {
    expect(lengthOf(corner)).toBe(7);
    expect(pointAlong(corner, 0)).toEqual({ x: 0, y: 0 });
    expect(pointAlong(corner, 3)).toEqual({ x: 3, y: 0 });
    expect(pointAlong(corner, 5)).toEqual({ x: 3, y: 2 });
    expect(pointAlong(corner, 50)).toEqual({ x: 3, y: 4 });
    expect(pointAlong([{ x: 1, y: 1 }, { x: 1, y: 1 }], 0)).toEqual({ x: 1, y: 1 });
  });
});
