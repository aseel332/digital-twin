import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { wallBlocks } from '../../src/layout/blocks.ts';
import type { Equipment } from '../../src/layout/equipment.ts';
import { frontOf } from '../../src/layout/front.ts';
import { boxContains, rectContains } from '../../src/layout/geometry.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { allNodes, buildTree } from '../../src/layout/tree.ts';
import type { Layout, PlacedObject } from '../../src/layout/types.ts';
import { COLOUR_CHART, PICTURE } from '../../src/products/colour-chart.ts';
import { PICTURES, pictureOn } from '../../src/products/notice-art.ts';
import { createEquipmentModel } from '../../src/world/equipment-models.ts';
import { printOf } from '../../src/world/equipment.ts';
import { testPen } from './test-pen.ts';
import { standsOn } from './stacks.ts';

const { types } = layout;
const store = buildTree(layout);
const nodes = allNodes(store);
const zoneOf = (id: string) => store.children.find((zone) => zone.id === id)!;
const { equipment } = openScene(layout)!;

describe('pictures on signs, screens and labels', () => {
  /** What things in the store show: words, an order, or nothing. */
  const shown = Object.keys(PICTURES).flatMap((type) => {
    const all = equipment.filter((each) => each.type === type).map(({ sign: own, order }) => ({ sign: own, order }));
    return [...new Map(all.map((each) => [JSON.stringify(each), { type, ...each }])).values()];
  });

  it('are all in the store', () => {
    expect(new Set(shown.map(({ type }) => type))).toEqual(new Set(Object.keys(PICTURES)));
  });

  it.each(shown)('are drawn on a $type with letters that are loaded in time, above the colour chart: $sign.title $order', ({ type, ...own }) => {
    const { pen, words, areas } = testPen();
    const { draw, text } = pictureOn(type, own)!;
    draw(pen, 1024);
    const missing = [...new Set(words.join(''))].filter((letter) => !text.includes(letter));
    expect(missing).toEqual([]);
    const chart = areas.slice(-Object.keys(COLOUR_CHART).length);
    expect(Math.min(...chart.map(({ y }) => y))).toBeCloseTo(PICTURE.height * 1024);
    expect(Math.max(...chart.map(({ y, height }) => y + height))).toBeLessThanOrEqual(1024);
    for (const { x, y, width, height } of areas.slice(0, -chart.length)) {
      expect(Math.min(x, y)).toBeGreaterThan(-1);
      expect(x + width).toBeLessThan(1025);
      expect(y + height).toBeLessThan(PICTURE.height * 1024 + 1);
    }
  });

  it('fits every part of a picture above the chart, without overlaps', () => {
    for (const [type, panels] of Object.entries(PICTURES)) {
      const parts = Object.values(panels) as { x: number; y: number; width: number; height: number }[];
      parts.forEach((part, i) => {
        expect(part.x + part.width, type).toBeLessThanOrEqual(1);
        expect(part.y + part.height, type).toBeLessThanOrEqual(PICTURE.height);
        for (const other of parts.slice(i + 1)) {
          const apart = part.x + part.width <= other.x || other.x + other.width <= part.x || part.y + part.height <= other.y || other.y + other.height <= part.y;
          expect(apart, type).toBe(true);
        }
      });
    }
  });

  it('has the shape of the thing that it is on', () => {
    for (const type of ['wall-sign', 'notice-board', 'delivery-bag'] as const) {
      const { width, height } = PICTURES[type].front;
      expect(width / height, type).toBeCloseTo(types[type]!.size.width / types[type]!.size.height);
    }
    // The two halves of the shop's sign are drawn below each other.
    const { width, height } = PICTURES['shop-sign'].left;
    expect((2 * width) / height).toBeCloseTo(types['shop-sign']!.size.width / types['shop-sign']!.size.height);
  });

  it('is only on things that have one, and signs that say the same share it', () => {
    expect(pictureOn('stool')).toBeUndefined();
    const signs = equipment.filter(({ type }) => type === 'wall-sign');
    const [first, second] = signs.filter(({ sign: own }) => own!.title === 'FIRE EXTINGUISHER') as [Equipment, Equipment];
    expect(printOf(first)!.key).toBe(printOf(second)!.key);
    expect(new Set(signs.map((each) => printOf(each)!.key)).size).toBe(new Set(signs.map(({ sign: own }) => own!.title)).size);
    // Not even two scooters in the same colour have the same number.
    const vehicles = equipment.filter(({ type }) => type === 'motorcycle' || type === 'scooter');
    expect(new Set(vehicles.map(({ sign: own }) => own!.title)).size).toBe(vehicles.length);
    for (const { sign: own } of vehicles) expect(own!.title).toMatch(/^KA 00 [A-Z] \d{4}$/);
  });
});

describe('signs', () => {
  it('say what a place is for, in English and in Hindi', () => {
    const signed = nodes.filter(({ type }) => type === 'wall-sign' || type === 'waste-bin');
    expect(signed.length).toBeGreaterThan(10);
    for (const { id, sign } of signed) {
      expect(sign!.title, id).toMatch(/^[A-Z][A-Z ,]+$/);
      expect(sign!.local, id).toMatch(/^[\u0900-\u097f][\u0900-\u097f ,-]+$/);
      expect(sign!.colour, id).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('keep damaged and expired goods apart from everything else', () => {
    const returns = zoneOf('returns');
    const rejects = nodes.filter(({ type }) => type === 'reject-crate' || type === 'crushed-carton');
    expect(rejects.length).toBeGreaterThan(8);
    const edge = layout.fittings.markings.find(({ id }) => id === 'rejects-edge')!;
    const [right, front] = [0, 1].map((axis) => Math.max(...edge.points.map((point) => point[axis]!))) as [number, number];
    const area = { ...returns.box, width: right - returns.box.x, depth: front - returns.box.y };
    for (const { id, box } of rejects) expect(boxContains(area, box), id).toBe(true);
    const others = returns.children.filter(({ type, box }) => type !== 'wall-sign' && rectContains(area, box.x + box.width / 2, box.y + box.depth / 2));
    expect(others.map(({ type }) => type).filter((type) => !['reject-crate', 'crushed-carton', 'pallet'].includes(type!))).toEqual([]);
  });

  it('are followed: nothing with goods in it stands on the floor of the back rooms', () => {
    const goods = ['receiving', 'returns'].flatMap((id) => zoneOf(id).children.filter(({ fill, holds }) => fill || holds));
    expect(goods.length).toBeGreaterThan(30);
    expect(goods.filter(({ box }) => box.up < 0.1).map(({ id }) => id)).toEqual([]);
  });
});

describe('things on walls', () => {
  const walls = layout.walls.flatMap((wall) => wallBlocks(wall, layout.size.height));
  const hanging = nodes.filter(({ type }) => type && types[type]!.hangs);

  it('hang with their back against a wall, where people can reach or read them', () => {
    expect(hanging.length).toBeGreaterThan(15);
    for (const { id, type, box, facing } of hanging) {
      const front = frontOf(box, facing ?? 'high');
      for (const side of [0.02, front.width - 0.02]) {
        for (const up of [box.up + 0.02, box.up + box.height - 0.02]) {
          const behind = front.at(side, front.depth + 0.015);
          const inWall = walls.some((wall) => rectContains(wall, behind.x, behind.y) && up >= wall.up && up <= wall.up + wall.height);
          expect(inWall, `${id} at ${side}, ${up}`).toBe(true);
        }
      }
      // The name of the shop is above its door, to be seen from the other side of the street.
      const [lowest, highest] = type === 'shop-sign' ? [2.4, layout.size.height] : [0.7, 2.7];
      expect(box.up, id).toBeGreaterThan(lowest);
      expect(box.up + box.height, id).toBeLessThan(highest);
      // Someone in the same room can stand in front of it.
      const ahead = front.at(front.width / 2, -0.1);
      const zone = store.children.find(({ children }) => children.some((child) => child.id === id))!;
      expect(rectContains(zone.box, ahead.x, ahead.y), id).toBe(true);
    }
  });
});

describe('things that stand on others', () => {
  // Bags in pigeonholes have tests of their own.
  const standing = equipment.filter(({ type, place, parcel, pigeonhole }) => !place && !parcel && !pigeonhole && !types[type]!.hangs);
  const models = new Map<string, Mesh>();
  const modelOf = (type: string): Mesh => {
    if (!models.has(type)) models.set(type, new Mesh(createEquipmentModel(type, types[type]!, true), new MeshBasicMaterial({ side: DoubleSide })));
    return models.get(type)!;
  };

  it('touch the model of what is below them, and don\'t sink into it', () => {
    const steps = [-0.49, -0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45, 0.49];
    const heights = standing.flatMap((item) => {
      if (item.up === 0) return [];
      const { x, y, up, turn, size, id } = item;
      const below = standing.filter((other) => other !== item && standsOn(item, other));
      const hits = below.flatMap((other) => {
        const mesh = modelOf(other.type);
        mesh.position.set(other.x, other.up, other.y);
        mesh.rotation.y = other.turn;
        mesh.updateMatrixWorld();
        return steps.flatMap((i) => steps.flatMap((j) => {
          const [across, along] = [i * size.width, j * size.depth];
          const from = new Vector3(x + across * Math.cos(turn) + along * Math.sin(turn), up + 0.1, y - across * Math.sin(turn) + along * Math.cos(turn));
          return new Raycaster(from, new Vector3(0, -1, 0)).intersectObject(mesh)[0]?.point.y ?? [];
        }));
      });
      // The rim of a crate comes a little higher than the foot in it.
      const rim = Math.max(0, ...below.map((other) => other.up + other.size.height - up));
      return [{ id, gap: up + rim - Math.max(...hits) }];
    });
    expect(heights.length).toBeGreaterThan(40);
    expect(heights.filter(({ gap }) => Math.abs(gap) > 0.003)).toEqual([]);
  });

  it('are turned towards a side by the way they face', () => {
    const place = (more: Partial<PlacedObject>) => {
      const object: PlacedObject = { id: 'test', type: 'office-desk', x: 1, y: 1, ...more };
      const changed: Layout = { ...layout, zones: layout.zones.map((zone) => (zone.id === 'racks' ? { ...zone, objects: [object] } : zone)) };
      return allNodes(buildTree(changed)).find(({ id }) => id === 'test')!;
    };
    expect(place({}).turn).toBeUndefined();
    expect(place({ facing: 'low' }).turn).toBeCloseTo(Math.PI);
    const { box, turn } = place({ facing: 'right' });
    expect([box.width, box.depth]).toEqual([0.6, 1.2]);
    expect(turn).toBeCloseTo(Math.PI / 2);
    expect(place({ facing: 'right', turn: 10 }).turn).toBeCloseTo(Math.PI / 2 + Math.PI / 18);
    // What is in a container is measured straight, so it can't be turned when it is full.
    const contents = [{ id: 'box', type: 'small-carton', x: 0, y: 0 }];
    expect(() => place({ type: 'crate', contents })).not.toThrow();
    expect(() => place({ type: 'crate', contents, facing: 'right' })).toThrow('test');
  });
});
