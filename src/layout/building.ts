import { wallBlocks, type Block } from './blocks.ts';
import { cropRect, expandRect, rectsOverlap } from './geometry.ts';
import type { Axis, Box, Layout, Opening, Position, Rect, Side, Wall, Zone } from './types.ts';

/** What a part of the building is made of. */
export type Finish =
  | 'floor'
  | 'ground'
  | 'plaster'
  | 'panel'
  | 'cladding'
  | 'outer-paint'
  | 'plinth'
  | 'skirting'
  | 'frame'
  | 'steel'
  | 'door'
  | 'dark'
  | 'lamp';

export interface Part extends Box {
  id: string;
  finish: Finish;
}

/** A tube light, described by its centre. */
export interface Tube {
  id: string;
  along: Axis;
  x: number;
  y: number;
  up: number;
  /** Height of the ceiling it belongs to. */
  ceiling: number;
}

/** A 4 ft LED tube light, the usual size in Indian shops. */
export const TUBE_SIZE = { length: 1.2, width: 0.06, height: 0.05 } as const;

const SLAB = 0.2;
const GROUND_DROP = 0.02;
const COLD_CEILING = 0.08;
const SKIRTING = { height: 0.1, thickness: 0.012 } as const;
/** Panels on the front of the building, from one to the next, and the dark sheet that shows in the gaps between them. */
const CLADDING = { thickness: 0.02, sheet: 0.005, gap: 0.012, step: 1.2 } as const;
/** The painted outside of the other walls, with a darker band at the bottom that hides splashes of mud. */
const OUTSIDE = { paint: 0.006, plinth: 0.02, plinthHeight: 0.75 } as const;
/** The low wall around the flat roof, with a stone cap that sticks out a little. */
const PARAPET = { height: 0.95, thickness: 0.15, cap: 0.06, overhang: 0.03 } as const;
const FRAME = { width: 0.05, overlap: 0.02 } as const;
const LEAF_THICKNESS = { door: 0.04, 'cold-door': 0.08 } as const;
const SHUTTER = { guide: 0.07, drum: 0.32, bar: 0.08 } as const;

/** Every box-shaped part of the building, without the objects in it. */
export function buildingParts(layout: Layout): Part[] {
  const { height } = layout.size;
  const store = { x: 0, y: 0, width: layout.size.width, depth: layout.size.depth };
  const shell = expandRect(store, 0.2);
  return [
    { id: 'floor', finish: 'floor', ...shell, up: -0.1, height: 0.1 },
    { id: 'ground', finish: 'ground', ...layout.site, up: -0.1 - GROUND_DROP, height: 0.1 },
    { id: 'ceiling', finish: 'plaster', ...shell, up: height, height: SLAB },
    ...layout.zones.filter((zone) => zone.ownCeiling).map((zone): Part => ({
      id: `${zone.id}-ceiling`,
      finish: 'panel',
      ...cropRect(expandRect(zone, 0.05), store),
      up: zone.height,
      height: COLD_CEILING,
    })),
    ...layout.fittings.beams.map(({ id, drop, x, y, width, depth }): Part => ({
      id, finish: 'plaster', x, y, width, depth, up: height - drop, height: drop,
    })),
    ...layout.walls.flatMap((wall) => wallParts(wall, height)),
    ...layout.walls.filter((wall) => wall.outer).flatMap((wall) => outsideParts(wall, shell, height)),
    ...doorLeaves(layout),
    ...coldDoorFittings(layout),
  ];
}

/** Open doors, which are solid: a person has to walk around them. */
export function doorLeaves(layout: Layout): (Part & Block)[] {
  return layout.walls.flatMap((wall) =>
    (wall.openings ?? []).flatMap((opening) => {
      const leaf = doorLeaf(wall, opening);
      return leaf ? [leaf] : [];
    }),
  );
}

/** Open cold-room doors show their inside: a rubber seal around the edge, a steel plate at the bottom, hinges and the handle. */
function coldDoorFittings(layout: Layout): Part[] {
  const [seal, plate, handle, hinge] = [0.03, 0.22, { width: 0.05, height: 0.2 }, { width: 0.05, height: 0.12 }];
  return layout.walls.flatMap((wall) =>
    (wall.openings ?? []).filter(({ kind }) => kind === 'cold-door').flatMap((opening) => {
      const { from, to } = opening;
      const leaf = doorLeaf(wall, opening)!;
      const [start, end] = opening.hinge === 'from' ? [from - (to - from), from] : [to, to + (to - from)];
      const face = opening.leafSide === 'low' ? leaf.y : leaf.y + leaf.depth;
      const top = leaf.up + leaf.height;
      const piece = (part: string, finish: Finish, left: number, right: number, up: number, height: number, thick: number): Part => ({
        ...{ id: `${opening.id}-${part}`, finish, up, height },
        ...place(wall, left, right, ...((opening.leafSide === 'low' ? [face - thick, face] : [face, face + thick]) as [number, number])),
      });
      // The free end is the far one, because the door is folded back.
      const free = opening.hinge === 'from' ? start + 0.09 : end - 0.09 - handle.width;
      const hung = opening.hinge === 'from' ? end - hinge.width : start;
      return [
        piece('seal', 'dark', start, end, top - seal, seal, 0.006),
        piece('seal', 'dark', start, end, leaf.up, seal, 0.006),
        piece('seal', 'dark', start, start + seal, leaf.up + seal, leaf.height - 2 * seal, 0.006),
        piece('seal', 'dark', end - seal, end, leaf.up + seal, leaf.height - 2 * seal, 0.006),
        piece('plate', 'steel', start + seal, end - seal, leaf.up + seal, plate, 0.002),
        piece('handle', 'steel', free, free + handle.width, 1, handle.height, 0.012),
        piece('lever', 'dark', free + 0.012, free + handle.width - 0.012, 1.03, handle.height * 0.7, 0.05),
        ...[0.3, 1.05, 1.75].map((up) => piece('hinge', 'steel', hung, hung + hinge.width, up, hinge.height, 0.016)),
      ];
    }),
  );
}

/** One of the overlapping strips of clear plastic that keep the cold in while a door is open. */
export interface Strip extends Box {
  id: string;
  along: Axis;
}

const STRIP = { width: 0.2, overlap: 0.035, thickness: 0.002, offGround: 0.02 } as const;

export function curtainStrips(layout: Layout): Strip[] {
  return layout.walls.flatMap((wall) =>
    (wall.openings ?? []).filter(({ kind }) => kind === 'cold-door').flatMap(({ id, from, to, height }) => {
      const { low, high } = faces(wall);
      const count = Math.ceil((to - from - STRIP.overlap) / (STRIP.width - STRIP.overlap));
      const step = (to - from - STRIP.width) / (count - 1);
      return Array.from({ length: count }, (_, i): Strip => {
        // Every other strip hangs a little further back.
        const middle = (low + high) / 2 + (i % 2) * 2 * STRIP.thickness;
        return {
          ...{ id: `${id}-strip-${i + 1}`, along: axisOf(wall), up: STRIP.offGround, height: height - STRIP.offGround },
          ...place(wall, from + i * step, from + i * step + STRIP.width, middle, middle + STRIP.thickness),
        };
      });
    }),
  );
}

/** The height of the ceiling above a point. Cold rooms have their own. */
export function ceilingAbove({ zones, size }: Layout, { x, y }: Pick<Position, 'x' | 'y'>): number {
  const room = zones.find((zone) => zone.ownCeiling && rectsOverlap(zone, { x, y, width: 0.01, depth: 0.01 }));
  return room?.height ?? size.height;
}

export function tubeLights(layout: Layout): Tube[] {
  const { lights, lightHeight } = layout.fittings;
  return lights.flatMap(({ id, along, x, y, count, spacing }) => {
    const ceiling = ceilingAbove(layout, { x, y });
    const up = Math.min(lightHeight, ceiling - TUBE_SIZE.height / 2);
    return Array.from({ length: count }, (_, i) => ({
      id: `${id}-${i + 1}`,
      along,
      x: along === 'x' ? x + i * spacing : x,
      y: along === 'y' ? y + i * spacing : y,
      up,
      ceiling,
    }));
  });
}

/** The box a tube light takes up. */
export function tubeBox({ along, x, y, up }: Tube, width: number = TUBE_SIZE.width): Box {
  const [sizeX, sizeY] = along === 'x' ? [TUBE_SIZE.length, width] : [width, TUBE_SIZE.length];
  return {
    x: x - sizeX / 2,
    y: y - sizeY / 2,
    up: up - TUBE_SIZE.height / 2,
    width: sizeX,
    depth: sizeY,
    height: TUBE_SIZE.height,
  };
}

/** The air inside an enclosed room, up to the faces of its walls. */
export function roomInterior(zone: Zone, walls: Wall[]): Box {
  let [left, right] = [zone.x, zone.x + zone.width];
  let [top, bottom] = [zone.y, zone.y + zone.depth];
  const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };
  for (const wall of walls.filter((candidate) => rectsOverlap(candidate, zone))) {
    if (axisOf(wall) === 'y') {
      if (wall.x < middle.x) left = Math.max(left, wall.x + wall.width);
      else right = Math.min(right, wall.x);
    } else if (wall.y < middle.y) top = Math.max(top, wall.y + wall.depth);
    else bottom = Math.min(bottom, wall.y);
  }
  return { x: left, y: top, up: 0, width: right - left, depth: bottom - top, height: zone.height };
}

/** The air inside every cold room. */
export function coldRooms({ zones, walls }: Layout): Box[] {
  return zones.filter(({ ownCeiling }) => ownCeiling).map((zone) => roomInterior(zone, walls));
}

/** The air inside every room that is cold enough for ice and mist. */
export function frostyRooms(layout: Layout): Box[] {
  return layout.zones.filter(({ frosty }) => frosty).map((zone) => roomInterior(zone, layout.walls));
}

function wallParts(wall: Wall, storeHeight: number): Part[] {
  const finish = wall.finish ?? 'plaster';
  const pieces = wallBlocks(wall, storeHeight);
  return [
    ...pieces.map(({ colour: _, ...piece }): Part => ({ ...piece, finish })),
    ...pieces.filter((piece) => piece.up === 0).map((piece): Part => ({
      ...expandRect(piece, SKIRTING.thickness),
      id: `${wall.id}-skirting`,
      finish: wall.finish === 'panel' ? 'steel' : 'skirting',
      up: 0,
      height: SKIRTING.height,
    })),
    ...(wall.openings ?? []).flatMap((opening) => openingParts(wall, opening)),
  ];
}

/** What an outer wall looks like from outside, up to the edge of the roof. Its ends reach around the corners of the building. */
function outsideParts(wall: Wall, shell: Rect, storeHeight: number): Part[] {
  const along = axisOf(wall);
  const [from, to] = along === 'x' ? [wall.x, wall.x + wall.width] : [wall.y, wall.y + wall.depth];
  const [first, last] = along === 'x' ? [shell.x, shell.x + shell.width] : [shell.y, shell.y + shell.depth];
  const { low, high } = faces(wall);
  const outside: Side = low <= (along === 'x' ? shell.y : shell.x) ? 'low' : 'high';
  /** From how far behind the outer face to how far in front of it. */
  const across = (behind: number, ahead: number): [number, number] => (outside === 'low' ? [low - ahead, low + behind] : [high - behind, high + ahead]);

  const covers = wallBlocks(wall, storeHeight).flatMap(({ x, y, width, depth, up, height }) => {
    const [start, end] = along === 'x' ? [x, x + width] : [y, y + depth];
    const [left, right] = [start === from ? first : start, end === to ? last : end];
    if (wall.front) return claddingParts(wall, { start: left, end: right, up, height }, across);
    const paint: Part = { id: `${wall.id}-paint`, finish: 'outer-paint', up, height, ...place(wall, left, right, ...across(0, OUTSIDE.paint)) };
    if (up > 0) return [paint];
    return [paint, { id: `${wall.id}-plinth`, finish: 'plinth' as const, up: -GROUND_DROP, height: OUTSIDE.plinthHeight, ...place(wall, left, right, ...across(0, OUTSIDE.plinth)) }];
  });
  const { height, thickness, cap, overhang } = PARAPET;
  const ahead = wall.front ? CLADDING.thickness : OUTSIDE.paint;
  return [
    ...covers,
    { id: `${wall.id}-parapet`, finish: wall.front ? 'cladding' : 'outer-paint', up: storeHeight, height: SLAB + height, ...place(wall, first, last, ...across(thickness, ahead)) },
    { id: `${wall.id}-cap`, finish: 'skirting', up: storeHeight + SLAB + height, height: cap, ...place(wall, first - overhang, last + overhang, ...across(thickness + overhang, ahead + overhang)) },
  ];
}

/** Metal panels side by side on the front of the building. */
function claddingParts(
  wall: Wall,
  { start, end, up, height }: { start: number; end: number; up: number; height: number },
  across: (behind: number, ahead: number) => [number, number],
): Part[] {
  const { thickness, sheet, gap, step } = CLADDING;
  const long = end - start;
  const count = Math.max(1, Math.round(long / step));
  const id = `${wall.id}-cladding`;
  return [
    { id, finish: 'dark', up, height, ...place(wall, start, end, ...across(0, sheet)) },
    ...Array.from({ length: count }, (_, i): Part => ({
      ...{ id, finish: 'cladding', up, height },
      ...place(wall, start + (i * long) / count, start + ((i + 1) * long) / count - gap, ...across(-sheet, thickness)),
    })),
  ];
}

function openingParts(wall: Wall, opening: Opening): Part[] {
  return opening.kind === 'shutter' ? shutterParts(wall, opening) : frameParts(wall, opening);
}

/** Trim around the edge of an opening, standing slightly proud of the wall. */
function frameParts(wall: Wall, { id, kind, from, to, height }: Opening): Part[] {
  const { low, high } = faces(wall);
  const { width, overlap } = FRAME;
  const finish: Finish = kind === 'cold-door' ? 'steel' : 'frame';
  const piece = (start: number, end: number, up: number, top: number): Part => ({
    id: `${id}-frame`,
    finish,
    ...place(wall, start, end, low - overlap, high + overlap),
    up,
    height: top - up,
  });
  return [
    piece(from - width, from + overlap, 0, height + width),
    piece(to - overlap, to + width, 0, height + width),
    piece(from + overlap, to - overlap, height - overlap, height + width),
  ];
}

/** A rolling shutter, fully open: side guides, the rolled-up drum, and its bottom bar. */
function shutterParts(wall: Wall, { id, from, to, height, inside }: Opening): Part[] {
  const { low, high } = faces(wall);
  const { guide, drum, bar } = SHUTTER;
  // Everything hangs on the inside face of the wall.
  const inwards = (depth: number): [number, number] =>
    inside === 'low' ? [low - depth, low] : [high, high + depth];
  const piece = (part: string, finish: Finish, start: number, end: number, depth: number, up: number, size: number): Part => ({
    id: `${id}-${part}`,
    finish,
    ...place(wall, start, end, ...inwards(depth)),
    up,
    height: size,
  });
  return [
    piece('guide', 'steel', from - guide, from, guide, 0, height),
    piece('guide', 'steel', to, to + guide, guide, 0, height),
    piece('drum', 'steel', from - guide, to + guide, drum, height, drum),
    piece('bar', 'dark', from, to, guide / 2, height - bar, bar),
  ];
}

function doorLeaf(wall: Wall, opening: Opening): (Part & Block) | undefined {
  const { id, kind, from, to, height, leafSide, hinge } = opening;
  if (kind !== 'door' && kind !== 'cold-door') return undefined;
  const { low, high } = faces(wall);
  const thickness = LEAF_THICKNESS[kind];
  const width = to - from;
  // Cold-room doors swing right back against the wall. Others stop square to it.
  const gap = FRAME.overlap;
  const [along, reach] = kind === 'cold-door' ? [width, thickness] : [thickness, width];
  const start = kind === 'cold-door'
    ? (hinge === 'from' ? from - along : to)
    : (hinge === 'from' ? from + gap : to - gap - along);
  const across: [number, number] = leafSide === 'low' ? [low - gap - reach, low - gap] : [high + gap, high + gap + reach];
  return {
    id: `${id}-leaf`,
    finish: kind === 'cold-door' ? 'panel' : 'door',
    colour: '#d5d8da',
    ...place(wall, start, start + along, ...across),
    up: 0.01,
    height: height - 0.02,
  };
}

function axisOf(wall: Rect): Axis {
  return wall.width >= wall.depth ? 'x' : 'y';
}

/** Where a wall's two long faces are. */
function faces(wall: Wall): { low: number; high: number } {
  return axisOf(wall) === 'x'
    ? { low: wall.y, high: wall.y + wall.depth }
    : { low: wall.x, high: wall.x + wall.width };
}

/** Turns distances along and across a wall into a place on the floor plan. */
function place(wall: Wall, start: number, end: number, low: number, high: number): Rect {
  return axisOf(wall) === 'x'
    ? { x: start, y: low, width: end - start, depth: high - low }
    : { x: low, y: start, width: high - low, depth: end - start };
}
