import { roomInterior } from './building.ts';
import type { Box, Layout } from './types.ts';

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
  site: number;
  hall: number;
  rooms: number;
}

/**
 * Splits the store into volumes, so that light never passes through a wall.
 * Each room gets its own, ending exactly at its walls. The main hall uses the
 * store's volume, and the ground outside uses the coarse one around everything.
 * Rooms are small, with lights close to their walls, so their points are closer.
 */
export function lightVolumes(layout: Layout, spacing: Spacing): LightVolume[] {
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
    ...layout.zones
      .filter((zone) => zone.enclosed)
      .map((zone) => volume(zone.id, roomInterior(zone, layout.walls), 2, spacing.rooms)),
    volume('hall', { x: 0, y: 0, up: 0, width, depth, height }, 1, spacing.hall),
    volume('site', { ...layout.site, up: 0, height }, 0, spacing.site),
  ];
}
