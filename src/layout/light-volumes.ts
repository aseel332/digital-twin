import { roomInterior } from './building.ts';
import { expandRect } from './geometry.ts';
import type { Box, Layout, Zone } from './types.ts';

/** A box of evenly spaced points where the light is measured. */
export interface LightVolume extends Box {
  id: string;
  /** Where volumes overlap, the highest priority wins. */
  priority: number;
  /** Number of points in each direction. */
  points: { x: number; y: number; up: number };
}

/** Distance between light points in each kind of volume, in metres. */
export interface Spacing {
  /** Along the racks. The other directions follow the shelves and aisles. */
  racks: number;
  site: number;
  hall: number;
  rooms: number;
}

/** Light is looked up in front of each surface. Around the edges of the site and above the roof, that is outside it, where it would be black. */
const PAST_SITE = { around: 2, above: 1.4 } as const;

/**
 * Splits the store into volumes, so that light never passes through a wall.
 * Each room gets its own, ending exactly at its walls. The main hall uses the
 * store's volume, and the ground outside uses the coarse one around everything.
 * Rooms are small, with lights close to their walls, so their points are closer.
 * The racks, if there are any, have their own, with points between the shelves.
 */
export function lightVolumes(layout: Layout, spacing: Spacing, hasRacks = true): LightVolume[] {
  const { width, depth, height } = layout.size;
  const volume = (id: string, box: Box, priority: number, apart: number): LightVolume => ({
    ...box,
    id,
    priority,
    points: {
      x: Math.max(2, Math.round(box.width / apart)),
      y: Math.max(2, Math.round(box.depth / apart)),
      // Light changes quickly with height, so the layers are closer together.
      up: Math.max(2, Math.round(box.height / Math.min(apart, 0.85))),
    },
  });
  // Highest priority first, so the graphics card can skip the rest.
  return [
    ...layout.zones.filter((zone) => hasRacks && zone.rackRows).map((zone) => rackVolume(zone, layout, spacing.racks)),
    ...layout.zones
      .filter((zone) => zone.enclosed)
      .map((zone) => volume(zone.id, intoOuterWalls(roomInterior(zone, layout.walls), layout), 2, spacing.rooms)),
    volume('hall', intoOuterWalls({ x: 0, y: 0, up: 0, width, depth, height }, layout), 1, spacing.hall),
    volume('site', { ...expandRect(layout.site, PAST_SITE.around), up: 0, height: height + PAST_SITE.above }, 0, spacing.site),
  ];
}

/**
 * Light is looked up a little way in front of each surface. For the back of a
 * pipe on a wall that is inside the wall, and it must not find daylight there.
 */
function intoOuterWalls(box: Box, { walls, size }: Layout): Box {
  const outer = walls.filter((wall) => wall.outer);
  const [right, bottom] = [box.x + box.width, box.y + box.depth];
  const x = box.x > 0 ? box.x : Math.min(...outer.map((wall) => wall.x));
  const y = box.y > 0 ? box.y : Math.min(...outer.map((wall) => wall.y));
  const width = (right < size.width ? right : Math.max(...outer.map((wall) => wall.x + wall.width))) - x;
  const depth = (bottom < size.depth ? bottom : Math.max(...outer.map((wall) => wall.y + wall.depth))) - y;
  return { ...box, x, y, width, depth };
}

/** How far the racks' volume reaches past them, up to the nearest wall, so its edge is out in the open. On the floor, tape in front of the robots' room covers the one edge that isn't at a wall. */
const PAST_RACKS = { bays: 5, rows: 3 } as const;

/**
 * Racks and aisles repeat, so the points repeat with them: one row of points
 * inside each rack, several along each aisle, and one layer above every shelf.
 * A point inside a panel or shelf would be dark and spoil the light around it.
 */
function rackVolume(zone: Zone, { types, size, fittings, walls }: Layout, apart: number): LightVolume {
  const { id, x, y, width, depth, rackRows = [] } = zone;
  const { size: bay, rack } = types['rack-bay']!;
  const rowSpacing = rackRows.length > 1 ? rackRows[1]!.y - rackRows[0]!.y : bay.depth;
  const step = rowSpacing / Math.round(rowSpacing / bay.depth);
  const shelfSpacing = rack!.shelfHeights[1]! - rack!.shelfHeights[0]!;

  const past = PAST_RACKS.bays * bay.width;
  const betweenWalls = roomInterior({ ...zone, x: x - past, width: width + 2 * past }, walls);
  const box = {
    x: betweenWalls.x,
    y: y - PAST_RACKS.rows * step,
    up: 0,
    width: betweenWalls.width,
    depth: depth + PAST_RACKS.rows * step,
  };
  // Stops short of the beams. The hall's volume covers the ceiling.
  const lowestBeam = size.height - Math.max(0, ...fittings.beams.map((beam) => beam.drop));
  const layers = Math.floor(lowestBeam / shelfSpacing);
  return {
    ...box,
    id,
    height: layers * shelfSpacing,
    priority: 2,
    points: { x: Math.round(box.width / apart), y: Math.round(box.depth / step), up: layers },
  };
}
