import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { drawFloorPlan } from '../../src/layout/floor-plan.ts';
import { boxContains, boxesOverlap, rectContains, rectsOverlap } from '../../src/layout/geometry.ts';
import { openScene, type OpenScene } from '../../src/layout/open-scene.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { allNodes, buildTree } from '../../src/layout/tree.ts';
import type { Box, Layout, Rect } from '../../src/layout/types.ts';
import { BODY_RADIUS, isFree, moveBody, obstaclesFrom, type Point } from '../../src/player/collide.ts';
import { stepWalk, type WalkState } from '../../src/player/walk.ts';

const store = buildTree(layout);
const nodes = allNodes(store);
const zones = nodes.filter((node) => node.kind === 'zone');
const scene = openScene(layout)!;
const obstacles = obstaclesFrom(scene.blocks);

/** Every pair that overlaps, by ID, so a failure says exactly what clashes. */
function clashes<T extends { id: string }>(items: T[], overlap: (a: T, b: T) => boolean): string[] {
  return items.flatMap((a, i) =>
    items.slice(i + 1).filter((b) => a.id !== b.id && overlap(a, b)).map((b) => `${a.id} and ${b.id}`),
  );
}

describe('layout data', () => {
  it('is the size of an average Instamart store', () => {
    const squareFeet = layout.size.width * layout.size.depth * 10.7639;
    expect(squareFeet).toBeGreaterThan(4100);
    expect(squareFeet).toBeLessThan(4300);
  });

  it('gives everything its own ID', () => {
    const ids = [
      ...nodes.map((node) => node.id),
      ...layout.walls.flatMap((wall) => [wall.id, ...(wall.openings ?? []).map((opening) => opening.id)]),
      ...Object.values(layout.fittings).flatMap((fitting) => (Array.isArray(fitting) ? fitting.map(({ id }) => id) : [])),
    ];
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });

  it('has no overlapping zones, and keeps indoor zones indoors', () => {
    expect(clashes(layout.zones, rectsOverlap)).toEqual([]);
    const indoors = new Set(layout.zones.filter((zone) => !zone.outside).map((zone) => zone.id));
    const outOfPlace = zones.filter((zone) => indoors.has(zone.id) !== boxContains(store.box, zone.box));
    expect(outOfPlace.map((zone) => zone.id)).toEqual([]);
  });

  it('has no overlapping walls or objects', () => {
    // Parcels lie at any angle, so the space around them says little. See parcels.test.ts.
    const parcels = new Set([...scene.sacks, ...scene.equipment.filter(({ parcel }) => parcel)].map(({ id }) => id));
    // The foot of a crate goes into the rim of the one below. See crates.test.ts.
    const foot = new Map(scene.equipment.map(({ id, type }) => [id, layout.types[type]!.stacks?.into ?? 0]));
    const blocks = scene.blocks.filter(({ id }) => !parcels.has(id)).map((block) => {
      const into = foot.get(block.id) ?? 0;
      return { ...block, up: block.up + into, height: block.height - into };
    });
    expect(clashes(blocks, boxesOverlap)).toEqual([]);
  });

  it('keeps every object inside its zone or container', () => {
    const outside = nodes.flatMap((parent) =>
      parent.kind === 'store'
        ? []
        : parent.children.filter((child) => !boxContains(parent.inside ?? parent.box, child.box)).map((child) => child.id),
    );
    expect(outside).toEqual([]);
  });

  it('keeps openings inside their walls and apart from each other', () => {
    for (const wall of layout.walls) {
      const alongX = wall.width >= wall.depth;
      let previousEnd = alongX ? wall.x : wall.y;
      for (const opening of [...(wall.openings ?? [])].sort((a, b) => a.from - b.from)) {
        expect(opening.from, opening.id).toBeGreaterThanOrEqual(previousEnd);
        expect(opening.to, opening.id).toBeGreaterThan(opening.from);
        expect(opening.height, opening.id).toBeLessThan(layout.size.height);
        previousEnd = opening.to;
      }
      expect(previousEnd, wall.id).toBeLessThanOrEqual(alongX ? wall.x + wall.width : wall.y + wall.depth);
    }
  });

  it('has 90 rack bays in the main hall, numbered along each aisle', () => {
    const bays = nodes.filter((node) => node.type?.startsWith('rack-bay') && node.id.startsWith('A')).map((node) => node.id);
    expect(bays).toHaveLength(90);
    expect(bays.filter((id) => id.startsWith('A0-'))).toHaveLength(10);
    for (const aisle of ['A1', 'A2', 'A3', 'A4']) {
      const expected = Array.from({ length: 20 }, (_, i) => `${aisle}-${String(i + 1).padStart(3, '0')}`);
      expect(bays.filter((id) => id.startsWith(`${aisle}-`))).toEqual(expected);
    }
  });
});

describe('walking through the store', () => {
  const STEP = 0.1;
  const spawn = scene.views[0]!.from;

  /** Every spot a person can walk to, on a 10 cm grid. */
  function reachableSpots(open: OpenScene): Point[] {
    const blocked = obstaclesFrom(open.blocks);
    const start = open.views[0]!.from;
    const key = (i: number, j: number): string => `${i},${j}`;
    const at = (i: number, j: number): Point => ({ x: start.x + i * STEP, y: start.y + j * STEP });
    const seen = new Set([key(0, 0)]);
    const queue: [number, number][] = [[0, 0]];
    for (const [i, j] of queue) {
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const next: [number, number] = [i + di, j + dj];
        if (seen.has(key(...next)) || !isFree(at(...next), blocked, open.area)) continue;
        seen.add(key(...next));
        queue.push(next);
      }
    }
    return queue.map(([i, j]) => at(i, j));
  }

  /** Whether a person standing at a spot is right next to a box. */
  const isBeside = ({ x, y }: Point, box: Rect): boolean => {
    const dx = Math.max(box.x - x, 0, x - box.x - box.width);
    const dy = Math.max(box.y - y, 0, y - box.y - box.depth);
    return Math.hypot(dx, dy) < BODY_RADIUS + STEP;
  };

  /** Zones must be entered. Objects, and the zone they fill, must be stood beside. */
  function unreachable(changed: Layout): string[] {
    const spots = reachableSpots(openScene(changed)!);
    return buildTree(changed).children.flatMap((zone) => {
      const filled = zone.children.some(({ box }) => box.width === zone.box.width && box.depth === zone.box.depth);
      const entered = filled || spots.some(({ x, y }) => rectContains(zone.box, x, y));
      // What stands on a table can be reached from beside the table. A sign on the wall has nothing below it.
      const below = (box: Box): Box => zone.children.find((each) => each.box.up === 0 && rectsOverlap(each.box, box))?.box ?? box;
      // Signs only have to be read.
      const things = zone.children.filter(({ type }) => type !== 'wall-sign');
      const missed = things.filter(({ box }) => !spots.some((spot) => isBeside(spot, box.up > 0 ? below(box) : box)));
      return [...(entered ? [] : [zone.id]), ...missed.map((object) => object.id)];
    });
  }

  const withoutOpening = (id: string): Layout => ({
    ...layout,
    walls: layout.walls.map((wall) => ({ ...wall, openings: (wall.openings ?? []).filter((o) => o.id !== id) })),
  });

  it('starts somewhere free', () => {
    expect(isFree(spawn, obstacles, scene.area)).toBe(true);
  });

  it('can reach every zone, rack bay and table, and what is on the tables', () => {
    expect(unreachable(layout)).toEqual([]);
  });

  it.each([
    ['returns-opening', 'returns'],
    ['staff-room-door', 'staff'],
    ['produce-door', 'produce'],
    ['chiller-door', 'chiller'],
    ['freezer-door', 'freezer'],
  ])('notices when %s is missing', (opening, zone) => {
    const inside = buildTree(layout).children.find(({ id }) => id === zone)!.children.filter(({ type }) => type !== 'wall-sign');
    expect(unreachable(withoutOpening(opening))).toEqual([zone, ...inside.map(({ id }) => id)]);
  });

  it('can reach the pigeonholes from both sides', () => {
    const { box } = nodes.find((node) => node.id === 'pigeonholes')!;
    const beside = reachableSpots(scene).filter((spot) => isBeside(spot, box));
    expect(beside.some(({ x }) => x < box.x)).toBe(true);
    expect(beside.some(({ x }) => x > box.x + box.width)).toBe(true);
  });

  it('walks from the truck door to the rider door', () => {
    // Behind the counter, and past the end of it.
    const route = [[5.2, 7.25], [5.2, 4.5], [24.6, 4.5], [24.39, 5.5], [24.39, 6.9], [25, 9.5], [27, 9.5]] as const;
    let state: WalkState = { ...spawn, velocityX: 0, velocityY: 0 };
    let seconds = 0;
    for (const [x, y] of route) {
      while (Math.hypot(x - state.x, y - state.y) > 0.15 && seconds < 60) {
        const yaw = Math.atan2(state.x - x, state.y - y);
        state = stepWalk(state, { forward: 1, right: 0, fast: false }, yaw, 1 / 60, (from, dx, dy) =>
          moveBody(from, dx, dy, obstacles, scene.area),
        );
        seconds += 1 / 60;
      }
    }
    expect(state.x).toBeCloseTo(27, 0);
    expect(seconds).toBeLessThan(35);
  });
});

describe('floor plan', () => {
  it('is up to date. If this fails, run "npm run floor-plan"', () => {
    const saved = readFileSync(new URL('../../docs/floor-plan.svg', import.meta.url), 'utf8');
    expect(saved).toBe(drawFloorPlan(layout));
  });
});
