import { describe, expect, it } from 'vitest';
import { nodeBlocks, wallBlocks } from '../../src/layout/blocks.ts';
import { buildingParts, doorLeaves, roomInterior, tubeBox, tubeLights } from '../../src/layout/building.ts';
import { boxContains, boxesOverlap, rectContains } from '../../src/layout/geometry.ts';
import { lightVolumes, type LightVolume } from '../../src/layout/light-volumes.ts';
import { rackBays, rackSurfaces, shelfLocations } from '../../src/layout/racks.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { allNodes, buildTree } from '../../src/layout/tree.ts';
import type { Box, Pipe, Wall } from '../../src/layout/types.ts';

const { size, walls, fittings, zones } = layout;
const store: Box = { x: 0, y: 0, up: 0, ...size };
const openings = walls.flatMap((wall) => (wall.openings ?? []).map((opening) => ({ wall, opening })));
const wallPieces = walls.flatMap((wall) => wallBlocks(wall, size.height));
const beams = fittings.beams.map((beam) => ({ ...beam, up: size.height - beam.drop, height: beam.drop }));
const tubes = tubeLights(layout);
const lamps = tubes.map((tube) => ({ id: tube.id, ...tubeBox(tube) }));
const pipes = fittings.pipes.map((pipe) => ({ id: pipe.id, ...pipeBox(pipe) }));
const objects = buildTree(layout).children.flatMap(nodeBlocks);

function pipeBox({ along, from, to, at, up, radius }: Pipe): Box {
  const [across, thickness] = [at - radius, 2 * radius];
  return along === 'x'
    ? { x: from, y: across, width: to - from, depth: thickness, up: up - radius, height: thickness }
    : { x: across, y: from, width: thickness, depth: to - from, up: up - radius, height: thickness };
}

/** Pairs that run into each other, by ID, so a failure says exactly what clashes. */
function clashes(first: (Box & { id: string })[], second: (Box & { id: string })[]): string[] {
  return first.flatMap((a) => second.filter((b) => boxesOverlap(a, b)).map((b) => `${a.id} and ${b.id}`));
}

/** The empty space a person or a crate passes through. */
function gap(wall: Wall, { from, to, height }: { from: number; to: number; height: number }): Box {
  return wall.width >= wall.depth
    ? { x: from, y: wall.y, width: to - from, depth: wall.depth, up: 0, height }
    : { x: wall.x, y: from, width: wall.width, depth: to - from, up: 0, height };
}

describe('building data', () => {
  it('describes every opening completely', () => {
    for (const { opening } of openings) {
      expect(['shutter', 'frame', 'door', 'cold-door', 'hatch'], opening.id).toContain(opening.kind);
      if (opening.kind === 'shutter') expect(['low', 'high'], opening.id).toContain(opening.inside);
      if (opening.kind === 'door' || opening.kind === 'cold-door') {
        expect(['low', 'high'], opening.id).toContain(opening.leafSide);
        expect(['from', 'to'], opening.id).toContain(opening.hinge);
      }
    }
  });

  it('puts shutters in outer walls only, opening indoors', () => {
    const shutters = openings.filter(({ opening }) => opening.kind === 'shutter');
    expect(shutters.map(({ wall }) => wall.outer)).toEqual([true, true]);
    const drums = buildingParts(layout).filter((part) => part.id.endsWith('-drum'));
    expect(drums).toHaveLength(2);
    expect(drums.every((drum) => boxContains(store, drum))).toBe(true);
  });

  it('keeps beams, pipes and lights indoors and clear of each other', () => {
    const everything = [...beams, ...pipes, ...lamps];
    expect(everything.filter((item) => !boxContains(store, item)).map((item) => item.id)).toEqual([]);
    expect(clashes(lamps, [...beams, ...pipes, ...wallPieces, ...objects])).toEqual([]);
    expect(clashes(pipes, [...beams, ...objects])).toEqual([]);
  });

  it('hangs everything above head height', () => {
    const lowest = Math.min(...[...beams, ...pipes, ...lamps].map((item) => item.up), ...fittings.cctv.map((c) => c.up));
    expect(lowest).toBeGreaterThan(2.4);
  });

  it('has a light in every indoor zone except the pigeonholes', () => {
    const dark = zones.filter(
      (zone) => !zone.outside && !tubes.some((tube) => rectContains(zone, tube.x, tube.y)),
    );
    expect(dark.map((zone) => zone.id)).toEqual(['pigeonhole-wall']);
  });

  it('hangs cold-room lights from the cold-room ceiling', () => {
    const chiller = zones.find((zone) => zone.id === 'chiller')!;
    const lights = tubes.filter((tube) => rectContains(chiller, tube.x, tube.y));
    expect(lights.length).toBeGreaterThan(0);
    for (const light of lights) {
      expect(light.ceiling).toBe(chiller.height);
      expect(boxContains({ ...chiller, up: 0 }, tubeBox(light))).toBe(true);
    }
  });

  it('puts every camera indoors, clear of walls and objects', () => {
    const solid = [...wallPieces, ...doorLeaves(layout), ...objects, ...beams];
    const cameras = [...layout.cameras.map(({ id, from }) => ({ id, ...from })), ...fittings.cctv];
    const badlyPlaced = cameras.filter(({ x, y, up }) => {
      const body = { x: x - 0.1, y: y - 0.1, up: up - 0.1, width: 0.2, depth: 0.2, height: 0.2 };
      return !boxContains(store, body) || solid.some((block) => boxesOverlap(block, body));
    });
    expect(badlyPlaced.map((camera) => camera.id)).toEqual([]);
    expect(layout.cameras).not.toEqual([]);
  });
});

describe('buildingParts', () => {
  const parts = buildingParts(layout);

  it('has no part without a size', () => {
    expect(parts.filter((part) => Math.min(part.width, part.depth, part.height) <= 0)).toEqual([]);
  });

  it('leaves every opening free to walk through', () => {
    const blocked = openings.flatMap(({ wall, opening }) => {
      const { x, y, up, width, depth, height } = gap(wall, opening);
      // Trim and the shutter's bottom bar may cover a few centimetres of the edges.
      const middle = { x: x + 0.03, y: y + 0.03, up: up + 0.001, width: width - 0.06, depth: depth - 0.06, height: height - 0.1 };
      return parts.filter((part) => boxesOverlap(part, middle)).map((part) => `${part.id} blocks ${opening.id}`);
    });
    expect(blocked).toEqual([]);
  });

  it('gives each cold room its own ceiling, above its doors', () => {
    const ceilings = parts.filter((part) => /^(produce|chiller|freezer)-ceiling$/.test(part.id));
    expect(ceilings.map((part) => part.up)).toEqual([2.6, 2.6, 2.6]);
  });
});

describe('doorLeaves', () => {
  const leaves = doorLeaves(layout);
  const leafOf = (id: string) => leaves.find((leaf) => leaf.id === `${id}-leaf`)!;

  it('has one for each door', () => {
    const doors = openings.filter(({ opening }) => opening.kind.endsWith('door'));
    expect(leaves.map((leaf) => leaf.id)).toEqual(doors.map(({ opening }) => `${opening.id}-leaf`));
  });

  it('opens ordinary doors square to the wall, on the chosen side', () => {
    const leaf = leafOf('staff-room-door');
    expect(leaf.width).toBeCloseTo(0.9);
    expect(leaf.x + leaf.width).toBeLessThan(4.45);
    expect(leaf.y).toBeCloseTo(12.52);
  });

  it('folds cold-room doors back against the wall, on either side', () => {
    const [produce, freezer] = [leafOf('produce-door'), leafOf('freezer-door')];
    expect(produce.x + produce.width).toBeCloseTo(10);
    expect(freezer.x).toBeCloseTo(19.25);
    for (const leaf of [produce, freezer]) expect(leaf.y + leaf.depth).toBeLessThan(3.8);
  });

  it('keeps doors clear of walls and objects', () => {
    expect(clashes(leaves, [...wallPieces, ...objects])).toEqual([]);
  });
});

describe('lightVolumes', () => {
  const spacing = { racks: 1.2, site: 2, hall: 1, rooms: 0.6 };
  const volumes = lightVolumes(layout, spacing, true);
  const enclosed = zones.filter((zone) => zone.enclosed).map((zone) => zone.id);
  const rooms = volumes.filter((volume) => enclosed.includes(volume.id));

  it('ends each room at the faces of its walls', () => {
    const receiving = zones.find((zone) => zone.id === 'receiving')!;
    const interior = roomInterior(receiving, walls);
    expect(interior.x).toBe(0);
    expect(interior.x + interior.width).toBeCloseTo(4.45);
    expect(interior.y).toBeCloseTo(4.05);
    expect(interior.y + interior.depth).toBeCloseTo(10.95);
  });

  it('never reaches into a wall from a room', () => {
    expect(rooms).toHaveLength(enclosed.length);
    expect(clashes(rooms, wallPieces)).toEqual([]);
  });

  it('starts with the highest priority, and covers the whole site', () => {
    const priorities = volumes.map((volume) => volume.priority);
    expect(priorities).toEqual([...priorities].sort((a, b) => b - a));
    expect(volumes.at(-1)).toMatchObject({ id: 'site', ...layout.site });
  });

  it('keeps measuring points out of walls and ceilings', () => {
    const solid = [...wallPieces, ...buildingParts(layout).filter((part) => part.id.endsWith('ceiling'))];
    for (const room of rooms) expect(blockedPoints(room, solid), room.id).toEqual([]);
  });

  describe('for the racks', () => {
    const volume = volumes.find((each) => each.id === 'racks')!;
    const mediumVolume = lightVolumes(layout, { racks: 2.4, site: 4, hall: 2, rooms: 1.5 })[0]!;
    const bays = rackBays(allNodes(buildTree(layout)));

    it('has points all around them, and none inside a shelf or panel', () => {
      expect(bays.filter(({ box }) => !boxContains(volume, box)).map((bay) => bay.id)).toEqual([]);
      expect(blockedPoints(volume, [...rackSurfaces(bays, layout.racks), ...wallPieces, ...beams])).toEqual([]);
    });

    it('stays out of the rooms, whose light is their own', () => {
      const interiors = zones.filter((zone) => zone.enclosed).map((zone) => roomInterior(zone, walls));
      for (const each of [volume, mediumVolume]) {
        expect(blockedPoints(each, [...interiors, ...wallPieces])).toEqual([]);
        expect(interiors.filter((room) => boxesOverlap(room, each))).toEqual([]);
      }
    });

    it('has a point above every shelf of every bay', () => {
      const points = pointsIn(volume);
      for (const bay of bays) {
        const unmeasured = shelfLocations(bay, layout.racks).filter(({ space }) => {
          const aboveShelf = { ...bay.box, up: space.up, height: space.height };
          return !points.some((point) => boxContains(aboveShelf, point));
        });
        expect(unmeasured.map((location) => location.code)).toEqual([]);
      }
    });

    it('is left out when there are none', () => {
      expect(lightVolumes(layout, spacing, false).map((each) => each.id)).not.toContain('racks');
    });
  });
});

/** Tiny boxes around the places where a volume measures light. */
function pointsIn({ points, ...box }: LightVolume): Box[] {
  const steps = (count: number) => Array.from({ length: count }, (_, i) => (i + 0.5) / count);
  const size = 0.04;
  return steps(points.x).flatMap((i) =>
    steps(points.y).flatMap((j) =>
      steps(points.up).map((k) => ({
        x: box.x + i * box.width - size / 2,
        y: box.y + j * box.depth - size / 2,
        up: box.up + k * box.height - size / 2,
        ...{ width: size, depth: size, height: size },
      })),
    ),
  );
}

function blockedPoints(volume: LightVolume, solid: Box[]): string[] {
  return pointsIn(volume)
    .filter((point) => solid.some((block) => boxesOverlap(block, point)))
    .map(({ x, y, up }) => `${x.toFixed(2)} ${y.toFixed(2)} ${up.toFixed(2)}`);
}
