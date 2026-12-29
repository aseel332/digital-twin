import { ceilingAbove } from './building.ts';
import { rectContains } from './geometry.ts';
import type { CctvCamera, FixedCamera, Layout, Position } from './types.ts';

/** How far the front of a camera is from the middle of its body. */
export const LENS = 0.103;
/** The wide lens of an ordinary security camera, from top to bottom in degrees. */
const CCTV_ANGLE = 75;

/** A place this far in front of a security camera, or behind it if negative. */
export function inFrontOf({ x, y, up, lookAt }: CctvCamera, distance: number): Position {
  const [dx, dy, dUp] = [lookAt.x - x, lookAt.y - y, lookAt.up - up];
  const scale = distance / Math.hypot(dx, dy, dUp);
  return { x: x + dx * scale, y: y + dy * scale, up: up + dUp * scale };
}

/** Everything that can be looked through: the fixed views, and the store's own security cameras. */
export function viewpoints({ cameras, fittings }: Layout): FixedCamera[] {
  return [
    ...cameras,
    ...fittings.cctv.map((camera): FixedCamera => ({
      id: camera.id,
      name: `${camera.name} CCTV`,
      // Just past the lens, or the camera would only see itself.
      from: inFrontOf(camera, LENS + 0.02),
      to: camera.lookAt,
      angle: CCTV_ANGLE,
    })),
  ];
}

/** Where a camera's arm is fixed: the ceiling above it, or outside, the wall behind it. */
export function armEnd(layout: Layout, { x, y, up }: CctvCamera): Position {
  const { width, depth } = layout.size;
  if (rectContains({ x: 0, y: 0, width, depth }, x, y)) return { x, y, up: ceilingAbove(layout, { x, y }) };
  return { x: Math.min(Math.max(x, 0), width), y: Math.min(Math.max(y, 0), depth), up };
}
