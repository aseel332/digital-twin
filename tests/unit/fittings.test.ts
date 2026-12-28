import { Box3, type Group, InstancedMesh, type Material, Mesh, MeshStandardNodeMaterial, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { ceilingAbove, coldRooms, frostyRooms } from '../../src/layout/building.ts';
import { frontOf } from '../../src/layout/front.ts';
import { boxContains } from '../../src/layout/geometry.ts';
import { mainAisles, rackBays, tieBeams } from '../../src/layout/racks.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { allNodes, buildTree } from '../../src/layout/tree.ts';
import type { Box } from '../../src/layout/types.ts';
import { createFittings } from '../../src/world/fittings.ts';
import { chooseQuality } from '../../src/world/quality.ts';
import { createRacks } from '../../src/world/racks.ts';
import { middleOfAisle, middleOfRoom } from '../../src/world/reflections.ts';

const [high, low] = ['high', 'low'].map((name) => chooseQuality(name, ''));
const { coolers, hoses, markings, fans: ceilingFans } = layout.fittings;
const rooms = coldRooms(layout);

const meshes = (group: Group, name: string): Mesh[] => group.children.filter((child): child is Mesh => child instanceof Mesh && child.name === name);
const space = (mesh: Mesh): Box3 => new Box3().setFromObject(mesh);
const corners = (mesh: Mesh): number => mesh.geometry.attributes.position!.count;
/** Whether something is inside a room, or part of a millimetre into its walls. */
const isInside = ({ min, max }: Box3, room: Box): boolean =>
  boxContains(
    { x: room.x - 0.0005, y: room.y - 0.0005, up: room.up, width: room.width + 0.001, depth: room.depth + 0.001, height: room.height + 0.001 },
    { x: min.x, y: min.z, up: min.y, width: max.x - min.x, depth: max.z - min.z, height: max.y - min.y },
  );
const isMarked = (material: Material | Material[]): boolean => (material as { reflects?: string }).reflects === 'cold room';

describe('createFittings', () => {
  const fittings = createFittings(layout, high!, true);

  it('hangs a cooling unit with all its fans from the ceiling of each cold room', () => {
    // The one with ice on it is drawn by itself.
    const [units, fans, marks] = ['coolers', 'cooler-fans', 'cooler-marks'].map((name) => meshes(fittings, name));
    expect([units!.length, fans!.length, marks!.length]).toEqual([2, 2, 2]);
    const highest = Math.max(...units!.map((mesh) => space(mesh).max.y));
    expect(highest).toBeCloseTo(2.6);

    const freezer = frostyRooms(layout)[0]!;
    const cooler = coolers.find(({ id }) => id === 'freezer-cooler')!;
    const icy = fans!.find((mesh) => isInside(space(mesh), freezer))!;
    const { min, max } = space(icy);
    const front = frontOf(cooler, cooler.facing).at(0, 0).y;
    expect(max.x - min.x).toBeGreaterThan(cooler.fanSize * cooler.fans);
    expect(min.x).toBeGreaterThan(cooler.x);
    expect(max.x).toBeLessThan(cooler.x + cooler.width);
    // On the front plate, bulging into the room.
    expect(min.z).toBeCloseTo(front);
    expect(max.z - front).toBeGreaterThan(0.04);
    expect(max.z - front).toBeLessThan(0.1);
  });

  it('only covers the unit in the freezer with ice', () => {
    const icy = meshes(fittings, 'coolers').filter(({ material }) => (material as MeshStandardNodeMaterial).colorNode);
    expect(icy).toHaveLength(1);
    expect(isInside(space(icy[0]!), frostyRooms(layout)[0]!)).toBe(true);
    const plain = meshes(createFittings(layout, low!, false), 'coolers');
    expect(plain.filter(({ material }) => (material as MeshStandardNodeMaterial).colorNode)).toEqual([]);
  });

  it('hangs the hose and strips inside the building, down to the floor', () => {
    const [hose] = meshes(fittings, 'hose');
    expect(rooms.some((room) => isInside(space(hose!), room))).toBe(true);
    expect(space(hose!).min.y).toBeLessThan(0.05);
    const [strips] = meshes(fittings, 'strip-curtains');
    const { min, max } = space(strips!);
    expect(min.y).toBeCloseTo(0.02);
    expect(max.y).toBeCloseTo(2, 0);
    // They sway a few centimetres to either side of the wall that they hang in.
    expect(max.z - min.z).toBeLessThan(0.2);
    expect((strips!.material as Material).transparent).toBe(true);
  });

  it('sticks tape flat on the floor, along the lines of the layout', () => {
    const tape = meshes(fittings, 'floor-tape');
    expect(tape).toHaveLength(new Set(markings.map(({ colour }) => colour)).size);
    const bounds = tape.map(space);
    for (const { min, max } of bounds) {
      expect(min.y).toBeCloseTo(0, 6);
      // Nobody trips over it, and it doesn't stop the walker.
      expect(max.y).toBeLessThan(0.002);
    }
    for (const { id, points } of markings) {
      for (const [x, y] of points as [number, number][]) {
        expect(bounds.some(({ min, max }) => x > min.x && x < max.x && y > min.z && y < max.z), id).toBe(true);
        const wall = layout.walls.find((each) => x > each.x && x < each.x + each.width && y > each.y && y < each.y + each.depth);
        expect(wall, id).toBeUndefined();
      }
    }
  });

  it('hangs the fan from the ceiling of the staff room, out of reach', () => {
    const [fan] = ceilingFans;
    const { min, max } = space(meshes(fittings, 'ceiling-fans')[0]!);
    expect(max.y).toBeCloseTo(ceilingAbove(layout, fan!));
    expect(min.y).toBeGreaterThan(2.5);
    const staff = layout.zones.find(({ id }) => id === 'staff')!;
    expect(isInside(new Box3(min, max), { ...staff, up: 0 })).toBe(true);
    for (const across of [max.x - min.x, max.z - min.z]) {
      expect(across).toBeGreaterThan(fan!.size * 0.75);
      expect(across).toBeLessThan(fan!.size + 0.01);
    }
  });

  it('uses fewer corners for slow computers', () => {
    const simple = createFittings(layout, low!, false);
    for (const name of ['cooler-fans', 'hose']) {
      const count = (group: Group) => meshes(group, name).reduce((sum, mesh) => sum + corners(mesh), 0);
      expect(count(simple), name).toBeLessThan(count(fittings) / 3);
    }
    expect(hoses).toHaveLength(meshes(simple, 'hose').length);
  });

  it('has no broken corners or directions', () => {
    for (const child of fittings.children) {
      const { position, normal } = (child as Mesh).geometry.attributes;
      expect(Array.from(position!.array).every(Number.isFinite), child.name).toBe(true);
      const lengths = Array.from({ length: normal!.count }, (_, i) => new Vector3().fromBufferAttribute(normal!, i).length());
      expect(Math.min(...lengths), child.name).toBeGreaterThan(0.99);
    }
  });
});

describe('createRacks', () => {
  const bays = rackBays(allNodes(buildTree(layout)));
  const freezer = frostyRooms(layout)[0]!;
  const isFrosty = ({ box }: { box: Box }): boolean => boxContains(freezer, box);
  const racks = createRacks(bays, tieBeams(layout), high!, true, isFrosty);
  const shelves = racks.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh && child.name === 'rack-shelves');

  it('draws every bay once, in the aisles, cold rooms and freezer', () => {
    expect(shelves.reduce((sum, { count }) => sum + count, 0)).toBe(bays.length);
    const cold = shelves.filter(({ material }) => isMarked(material));
    expect(cold.reduce((sum, { count }) => sum + count, 0)).toBe(19);
    const icy = cold.filter(({ material }) => (material as MeshStandardNodeMaterial).colorNode);
    expect(icy.reduce((sum, { count }) => sum + count, 0)).toBe(bays.filter(isFrosty).length);
  });

  it('shares materials within each place, because every new one takes time to prepare', () => {
    expect(new Set(shelves.map(({ material }) => material)).size).toBe(3);
  });

  it('has no ice without a freezer', () => {
    const plain = createRacks(bays, [], low!, false);
    const materials = plain.children.map((child) => (child as InstancedMesh).material as MeshStandardNodeMaterial);
    expect(materials.filter(({ colorNode }) => colorNode)).toEqual([]);
  });
});

describe('places to photograph', () => {
  it('are in the middle of an aisle and of a room, at eye height and clear of the racks', () => {
    const bays = rackBays(allNodes(buildTree(layout)));
    for (const from of [middleOfAisle(mainAisles(layout)), ...rooms.map(middleOfRoom)]) {
      const camera = { x: from.x - 0.1, y: from.y - 0.1, up: from.up - 0.1, width: 0.2, depth: 0.2, height: 0.2 };
      expect(from.up).toBe(1.5);
      expect(bays.filter(({ box }) => boxContains(box, camera))).toEqual([]);
    }
  });
});
