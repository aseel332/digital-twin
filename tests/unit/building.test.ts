import { describe, expect, it } from 'vitest';
import { nodeBlocks, wallBlocks } from '../../src/layout/blocks.ts';
import { buildingParts, ceilingAbove, coldRooms, curtainStrips, doorLeaves, frostyRooms, roomInterior, tubeBox, tubeLights } from '../../src/layout/building.ts';
import { boxContains, boxesOverlap, expandRect, rectContains } from '../../src/layout/geometry.ts';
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

describe('the front of the building', () => {
  const front = walls.find((wall) => wall.front)!;
  const cladding = buildingParts(layout).filter(({ id }) => id === `${front.id}-cladding`);
  const panels = cladding.filter(({ finish }) => finish === 'cladding');

  it('has panels on the street side, with dark gaps between them, and none in front of the door', () => {
    expect(walls.filter((wall) => wall.front)).toHaveLength(1);
    expect(panels.length).toBeGreaterThan(8);
    for (const { x, width } of cladding) {
      expect(x).toBeGreaterThanOrEqual(front.x + front.width);
      expect(x + width).toBeLessThan(front.x + front.width + 0.03);
    }
    cladding.forEach((part, i) => expect(cladding.slice(i + 1).filter((other) => boxesOverlap(part, other))).toEqual([]));
    for (const { from, to, height } of front.openings!) {
      const way: Box = { x: front.x, y: from, up: 0, width: 1, depth: to - from, height };
      expect(cladding.filter((part) => boxesOverlap(part, way))).toEqual([]);
    }
    // Together they cover the rest of the wall.
    const area = (parts: Box[]): number => parts.reduce((sum, { depth, height }) => sum + depth * height, 0);
    const dark = cladding.filter(({ finish }) => finish === 'dark');
    // They reach around both corners, over the ends of the side walls.
    const corners = 2 * 0.2 * size.height;
    expect(area(dark)).toBeCloseTo(area(wallBlocks(front, size.height)) + corners);
    expect(area(panels) / area(dark)).toBeGreaterThan(0.97);
  });
});

describe('the outside of the building', () => {
  const parts = buildingParts(layout);
  const shell = expandRect({ x: 0, y: 0, width: size.width, depth: size.depth }, 0.2);
  const painted = walls.filter((wall) => wall.outer && !wall.front);
  const partsOf = (id: string): typeof parts => parts.filter((part) => part.id === id);

  it('has paint on every other outer wall, with a darker band at the bottom', () => {
    expect(painted.map(({ id }) => id).toSorted()).toEqual(['north', 'south', 'west']);
    for (const { id } of painted) {
      const [paint, plinth] = [partsOf(`${id}-paint`), partsOf(`${id}-plinth`)];
      const long = id === 'west' ? shell.depth : shell.width;
      const opening = walls.find((wall) => wall.id === id)!.openings?.[0];
      const area = paint.reduce((sum, { width, depth, height }) => sum + Math.max(width, depth) * height, 0);
      expect(area, id).toBeCloseTo(long * size.height - (opening ? (opening.to - opening.from) * opening.height : 0));
      for (const part of [...paint, ...plinth]) {
        // On the outside only, and thin.
        expect(boxesOverlap(part, { ...shell, up: 0, height: size.height }), part.id).toBe(false);
        expect(Math.min(part.width, part.depth), part.id).toBeLessThan(0.03);
      }
      expect(plinth.length, id).toBe(opening ? 2 : 1);
    }
  });

  it('has a low wall around the whole roof, that hides its edge', () => {
    for (const { id } of walls.filter((wall) => wall.outer)) {
      const [[wall], [cap]] = [partsOf(`${id}-parapet`), partsOf(`${id}-cap`)];
      const long = Math.max(wall!.width, wall!.depth);
      expect(long, id).toBeCloseTo(id === 'north' || id === 'south' ? shell.width : shell.depth);
      expect(wall!.up, id).toBe(size.height);
      expect(cap!.up, id).toBeCloseTo(wall!.up + wall!.height);
    }
    const roof = parts.find(({ id }) => id === 'ceiling')!;
    for (const [x, y] of [[-0.202, 7], [26.202, 7], [13, -0.202], [13, 15.202]] as const) {
      const edge = { x, y, up: roof.up + 0.05, width: 0.001, depth: 0.001, height: roof.height - 0.1 };
      expect(parts.some((part) => part.id.endsWith('-parapet') && boxesOverlap(part, edge)), `${x}, ${y}`).toBe(true);
    }
  });

  it('is lit up to the top', () => {
    const highest = Math.max(...parts.map(({ up, height }) => up + height));
    const site = lightVolumes(layout, { racks: 1.2, site: 2, hall: 1, rooms: 0.6 }).find(({ id }) => id === 'site')!;
    expect(site.up + site.height).toBeGreaterThan(highest + 0.1);
  });
});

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

  it('hangs everything above head height, unless it is flat against a wall', () => {
    const hanging = pipes.filter((pipe) => pipe.x > 0.05 && pipe.y > 0.05);
    expect(pipes.length - hanging.length).toBe(1);
    const lowest = Math.min(...[...beams, ...hanging, ...lamps].map((item) => item.up), ...fittings.cctv.map((c) => c.up));
    expect(lowest).toBeGreaterThan(1.95);
    // Only cold rooms have low ceilings.
    const inHall = [...beams, ...hanging, ...lamps, ...fittings.cctv.map((c) => ({ ...c, up: c.up }))].filter(({ x, y }) => ceilingAbove(layout, { x, y }) === size.height);
    expect(Math.min(...inHall.map((item) => item.up))).toBeGreaterThan(2.4);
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

  it('puts every camera indoors, in the truck yard or in the street front, clear of walls and objects', () => {
    const street = { ...zones.find(({ id }) => id === 'street')!, up: 0 };
    const { x, y, depth } = layout.site;
    const yard: Box = { x, y, up: 0, width: -0.2 - x, depth, height: size.height };
    const solid = [...wallPieces, ...doorLeaves(layout), ...objects, ...beams];
    const cameras = [...layout.cameras.map(({ id, from }) => ({ id, ...from })), ...fittings.cctv];
    const badlyPlaced = cameras.filter(({ x, y, up }) => {
      const body = { x: x - 0.1, y: y - 0.1, up: up - 0.1, width: 0.2, depth: 0.2, height: 0.2 };
      return ![store, street, yard].some((place) => boxContains(place, body)) || solid.some((block) => boxesOverlap(block, body));
    });
    expect(badlyPlaced.map((camera) => camera.id)).toEqual([]);
    expect(layout.cameras).not.toEqual([]);
  });
});

describe('cold rooms', () => {
  const rooms = coldRooms(layout);
  const { coolers, hoses } = fittings;
  const inRoom = (box: Box): Box | undefined => rooms.find((room) => boxContains(room, box));

  it('are the three with their own ceiling, and only the freezer has ice and mist', () => {
    expect(rooms).toHaveLength(3);
    const freezer = zones.find(({ id }) => id === 'freezer')!;
    expect(frostyRooms(layout)).toEqual([roomInterior(freezer, walls)]);
    expect(rooms).toContainEqual(frostyRooms(layout)[0]);
  });

  it('have their ceiling right above them, and the store has its own everywhere else', () => {
    for (const { x, y, width, depth } of rooms) expect(ceilingAbove(layout, { x: x + width / 2, y: y + depth / 2 })).toBe(2.6);
    expect(ceilingAbove(layout, layout.spawn)).toBe(size.height);
  });

  it('each have a cooling unit, clear of the racks, lamps and pipes, with fans that fit on it', () => {
    expect(new Set(coolers.map(inRoom)).size).toBe(3);
    expect(coolers.every(inRoom)).toBe(true);
    // The camera hangs in front of the unit in the freezer, as in the photo.
    expect(clashes(coolers, [...lamps, ...pipes, ...objects, ...fittings.cctv.map(({ id, x, y, up }) => ({ id, x: x - 0.05, y: y - 0.05, up: up - 0.05, width: 0.1, depth: 0.1, height: 0.1 }))])).toEqual([]);
    for (const { id, fans, fanSize, width, height, up } of coolers) {
      expect(fans * fanSize, id).toBeLessThan(width);
      expect(fanSize, id).toBeLessThan(height - 0.05);
      expect(up, id).toBeGreaterThan(1.8);
    }
  });

  it('have a hose that runs from the cooling unit down to the floor, inside the room', () => {
    expect(hoses.length).toBeGreaterThan(0);
    for (const { id, points, radius } of hoses) {
      for (const { x, y, up } of points) {
        expect(inRoom({ x: x - radius, y: y - radius, up: up - radius, width: 2 * radius, depth: 2 * radius, height: 2 * radius }), id).toBeDefined();
      }
      const { x, y, up } = points[0]!;
      const cooler = coolers.find((each) => rectContains(expandRect(each, radius * 2), x, y))!;
      expect(up, id).toBeGreaterThanOrEqual(cooler.up);
      expect(points.at(-1)!.up, id).toBeLessThan(0.05);
    }
  });

  it('keep the cold in with strips that overlap, across the whole of each door', () => {
    const doors = openings.filter(({ opening }) => opening.kind === 'cold-door');
    const strips = curtainStrips(layout);
    for (const { wall, opening } of doors) {
      const own = strips.filter(({ id }) => id.startsWith(`${opening.id}-`)).toSorted((a, b) => a.x - b.x);
      expect(own[0]!.x, opening.id).toBeCloseTo(opening.from);
      expect(own.at(-1)!.x + own.at(-1)!.width, opening.id).toBeCloseTo(opening.to);
      own.slice(1).forEach((strip, index) => expect(strip.x, strip.id).toBeLessThan(own[index]!.x + own[index]!.width));
      expect(clashes(own, own.filter((strip) => !own.includes(strip)))).toEqual([]);
      for (const strip of own) {
        expect(strip.up, strip.id).toBeGreaterThan(0);
        expect(strip.up + strip.height, strip.id).toBeCloseTo(opening.height);
        expect(strip.y > wall.y && strip.y + strip.depth < wall.y + wall.depth, strip.id).toBe(true);
      }
    }
    expect(strips.every(({ id }) => doors.some(({ opening }) => id.startsWith(`${opening.id}-`)))).toBe(true);
  });

  it('have doors with a seal, a handle and hinges, that all touch the door', () => {
    for (const leaf of doorLeaves(layout).filter(({ finish }) => finish === 'panel')) {
      const own = buildingParts(layout).filter(({ id }) => id.startsWith(leaf.id.replace('-leaf', '-')) && /-(seal|plate|handle|lever|hinge)$/.test(id));
      expect(new Set(own.map(({ id }) => id.split('-').at(-1))), leaf.id).toEqual(new Set(['seal', 'plate', 'handle', 'lever', 'hinge']));
      const near = { ...expandRect(leaf, 0.001), up: leaf.up, height: leaf.height };
      expect(own.filter((part) => !boxesOverlap(part, near)).map(({ id }) => id)).toEqual([]);
    }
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

  it('never reaches from a room into the next one', () => {
    expect(rooms).toHaveLength(enclosed.length);
    const inner = walls.filter((wall) => !wall.outer).flatMap((wall) => wallBlocks(wall, size.height));
    expect(clashes(rooms, inner)).toEqual([]);
  });

  it('reaches through the outer walls, so that nothing on them is lit by the sun outside', () => {
    const outer = { x: -0.2, y: -0.2, width: size.width + 0.4, depth: size.depth + 0.4 };
    for (const volume of volumes.filter(({ id }) => id === 'hall' || enclosed.includes(id))) {
      const zone = zones.find(({ id }) => id === volume.id) ?? { ...store };
      if (zone.x === 0) expect(volume.x, volume.id).toBe(outer.x);
      if (zone.y === 0) expect(volume.y, volume.id).toBe(outer.y);
      if (zone.x + zone.width === size.width) expect(volume.x + volume.width, volume.id).toBeCloseTo(outer.x + outer.width);
      if (zone.y + zone.depth === size.depth) expect(volume.y + volume.depth, volume.id).toBeCloseTo(outer.y + outer.depth);
    }
  });

  it('starts with the highest priority, and covers the whole site', () => {
    const priorities = volumes.map((volume) => volume.priority);
    expect(priorities).toEqual([...priorities].sort((a, b) => b - a));
    const site = volumes.at(-1)!;
    expect(site.id).toBe('site');
    // Light is looked up in front of each surface, so there has to be some around the edges too.
    expect(boxContains(site, { ...expandRect(layout.site, 1.9), up: 0, height: size.height + 0.2 })).toBe(true);
  });

  it('keeps measuring points out of walls and ceilings', () => {
    const solid = [...wallPieces, ...buildingParts(layout).filter((part) => part.id.endsWith('ceiling'))];
    for (const room of rooms) expect(blockedPoints(room, solid), room.id).toEqual([]);
  });

  describe('for the racks', () => {
    const volume = volumes.find((each) => each.id === 'racks')!;
    const mediumVolume = lightVolumes(layout, { racks: 2.4, site: 4, hall: 2, rooms: 1.5 })[0]!;
    const bays = rackBays(allNodes(buildTree(layout))).filter(({ id }) => id.startsWith('A'));

    it('has points all around them, and none inside a shelf or panel', () => {
      expect(bays.filter(({ box }) => !boxContains(volume, box)).map((bay) => bay.id)).toEqual([]);
      expect(blockedPoints(volume, [...rackSurfaces(bays), ...wallPieces, ...beams])).toEqual([]);
    });

    it('stays out of the rooms, whose light is their own', () => {
      const interiors = zones.filter((zone) => zone.enclosed).map((zone) => roomInterior(zone, walls));
      for (const each of [volume, mediumVolume]) {
        expect(blockedPoints(each, [...interiors, ...wallPieces])).toEqual([]);
        expect(interiors.filter((room) => boxesOverlap(room, each))).toEqual([]);
      }
    });

    it('ends at a wall or under tape, so that no line of brighter floor shows', () => {
      const edges = [volume.x, volume.x + volume.width];
      const inner = walls.filter((wall) => !wall.outer && wall.depth > wall.width);
      for (const edge of edges) expect(inner.some(({ x, width }) => Math.min(Math.abs(edge - x), Math.abs(edge - x - width)) < 0.01), String(edge)).toBe(true);
      const tape = fittings.markings.find(({ id }) => id === 'charging-front')!;
      for (const [, y] of tape.points as [number, number][]) expect(Math.abs(y - volume.y)).toBeLessThan(0.02);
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
