import { Mesh, Raycaster, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { frontOf, turnTowards } from '../../src/layout/front.ts';
import { boxContains, boxesOverlap } from '../../src/layout/geometry.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { pigeonholeBoards, pigeonholeCode, pigeonholeLocations, pigeonholesIn } from '../../src/layout/pigeonholes.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import type { Box } from '../../src/layout/types.ts';
import { isClosedBag, orderBy, ORDERS } from '../../src/orders/orders.ts';
import { BODY_RADIUS, isFree, moveBody, obstaclesFrom } from '../../src/player/collide.ts';
import { createPigeonholes } from '../../src/world/pigeonholes.ts';

const store = openScene(layout)!;
const rack = store.pigeonholes[0]!;
const holes = pigeonholesIn(rack);
const bags = store.equipment.filter(({ type }) => isClosedBag(type));
const waiting = Object.keys(ORDERS).filter((number) => orderBy(number).stage === 'waiting');
/** How far a person can reach without leaning. */
const REACH = 0.7;

/** The box around something that stands straight. */
function boxOf({ x, y, up, size, turn }: (typeof bags)[number]): Box {
  const turned = Math.abs(Math.sin(turn)) > 0.5;
  const [width, depth] = turned ? [size.depth, size.width] : [size.width, size.depth];
  return { x: x - width / 2, y: y - depth / 2, up, width, depth, height: size.height };
}

describe('pigeonholes', () => {
  it('are numbered row by row, from the top left for whoever packs', () => {
    expect(store.pigeonholes).toHaveLength(1);
    expect(holes.map(({ number }) => number)).toEqual(holes.map((_, i) => i + 1));
    expect(pigeonholeCode(7)).toBe('P-007');
    const { columns, rows } = rack.design;
    expect(holes).toHaveLength(columns * rows);
    const [first, second, below] = [holes[0]!, holes[1]!, holes[columns]!];
    expect(first.space.up).toBeGreaterThan(below.space.up);
    expect(second.row).toBe(first.row);
    // The rack faces lower x, so its left is at lower y.
    expect(rack.facing).toBe('left');
    expect(second.space.y).toBeGreaterThan(first.space.y);
  });

  it('are the spaces between the boards, which fill the rack exactly', () => {
    const boards = pigeonholeBoards(rack);
    const pieces = [...boards, ...holes.map(({ space }) => space)];
    pieces.forEach((piece, i) => {
      expect(boxContains(rack.box, piece)).toBe(true);
      expect(pieces.slice(i + 1).filter((other) => boxesOverlap(piece, other))).toEqual([]);
    });
    const volume = ({ width, depth, height }: Box): number => width * depth * height;
    // All that is left is the space below the lowest shelf.
    const { foot, shelf, divider, columns } = rack.design;
    const under = (frontOf(rack.box, rack.facing).width - (columns + 1) * divider) * frontOf(rack.box, rack.facing).depth * (foot - shelf);
    expect(pieces.reduce((sum, piece) => sum + volume(piece), under)).toBeCloseTo(volume(rack.box));
  });

  it.each(['packed-bag', 'low-packed-bag'])('all fit a %s, with room for a hand', (type) => {
    const { width, depth, height } = layout.types[type]!.size;
    for (const { code, space } of holes) {
      const front = frontOf(space, rack.facing);
      expect(front.width, code).toBeGreaterThan(width + 0.03);
      expect(front.depth, code).toBeGreaterThan(depth);
      expect(space.height, code).toBeGreaterThan(height + 0.03);
    }
  });

  it('hold the bag of every order that waits for a rider, and leave the rest empty', () => {
    const inside = bags.filter((bag) => boxesOverlap(boxOf(bag), rack.box));
    expect(inside.map(({ order }) => order).toSorted()).toEqual(waiting.toSorted());
    for (const bag of inside) {
      const own = holes.find(({ number }) => number === orderBy(bag.order!).pigeonhole)!;
      expect(boxContains(own.space, boxOf(bag)), bag.id).toBe(true);
      expect(bag.up, bag.id).toBeCloseTo(own.space.up);
      // Riders read the label, so it is on their side.
      expect(bag.turn, bag.id).toBeCloseTo(turnTowards('right'), 0);
    }
    expect(inside.length).toBeLessThan(holes.length / 2);
  });

  it('are open on both sides, and nothing else is', () => {
    const mesh = createPigeonholes([rack]);
    const { box } = rack;
    const from = (y: number, up: number, side: 1 | -1): number => {
      const origin = new Vector3(side === 1 ? box.x - 1 : box.x + box.width + 1, up, y);
      return new Raycaster(origin, new Vector3(side, 0, 0), 0, 2 + box.width).intersectObject(mesh as Mesh).length;
    };
    for (const { code, space } of holes) {
      for (const side of [1, -1] as const) {
        for (const [across, high] of [[0.02, 0.02], [0.5, 0.5], [0.98, 0.98]] as const) {
          expect(from(space.y + across * space.depth, space.up + high * space.height, side), code).toBe(0);
        }
        expect(from(space.y + space.depth / 2, space.up - rack.design.shelf / 2, side), code).toBeGreaterThan(0);
        expect(from(space.y - rack.design.divider / 2, space.up + space.height / 2, side), code).toBeGreaterThan(0);
      }
    }
  });

  it('can be reached from both sides, by walking from the packing tables and from the street', () => {
    const blocked = obstaclesFrom(store.blocks);
    const sides = [
      { x: rack.box.x - BODY_RADIUS - 0.05, from: store.equipment.find(({ id }) => id === 'packing-table-1')! },
      { x: rack.box.x + rack.box.width + BODY_RADIUS + 0.05, from: undefined },
    ];
    for (const { x } of sides) {
      const start = { x, y: holes[0]!.space.y + holes[0]!.space.depth / 2 };
      for (const { code, space } of holes.slice(0, rack.design.columns)) {
        const stand = { x, y: space.y + space.depth / 2 };
        expect(isFree(stand, blocked, store.area), code).toBe(true);
        // The far side of a bag in the middle is within reach.
        expect(Math.abs(stand.x - (space.x + space.width / 2)), code).toBeLessThan(REACH);
        const end = moveBody(start, stand.x - start.x, stand.y - start.y, blocked, store.area);
        expect(Math.hypot(end.x - stand.x, end.y - stand.y), code).toBeLessThan(0.01);
      }
    }
    // Nobody has to kneel or climb.
    for (const { code, space } of holes) {
      expect(space.up, code).toBeGreaterThan(0.09);
      expect(space.up + 0.1, code).toBeLessThan(1.95);
    }
  });

  it('keep the two sides apart, so that riders stay out of the store', () => {
    const [packers, riders] = [rack.box.x - 0.4, rack.box.x + rack.box.width + 0.4];
    const blocked = obstaclesFrom(store.blocks);
    for (let y = rack.box.y + 0.3; y < rack.box.y + rack.box.depth; y += 0.5) {
      expect(moveBody({ x: riders, y }, packers - riders, 0, blocked, store.area).x).toBeGreaterThan(rack.box.x + rack.box.width);
    }
  });

  it('have their label on both sides, on the edge of the shelf below them', () => {
    const labels = pigeonholeLocations([rack]);
    expect(labels).toHaveLength(2 * holes.length);
    for (const { code, space } of holes) {
      const own = labels.filter((label) => label.code === code);
      expect(own.map(({ facing }) => facing).toSorted()).toEqual(['left', 'right']);
      expect(own.map(({ label }) => label.x).toSorted((a, b) => a - b)).toEqual([space.x, space.x + space.width]);
      for (const { label } of own) {
        expect(label.y).toBeCloseTo(space.y + space.depth / 2);
        expect(label.up).toBeCloseTo(space.up - rack.design.shelf / 2);
      }
    }
  });
});
