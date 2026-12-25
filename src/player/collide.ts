import type { Box, Rect } from '../layout/types.ts';

/** A person seen from above is a circle with this radius, in metres. */
export const BODY_RADIUS = 0.25;

/** Anything lower can be stepped over, and anything higher walked under. */
const STEP_HEIGHT = 0.05;
const BODY_HEIGHT = 1.75;
/** Short steps, so a fast walker can't pass through a thin wall. */
const LONGEST_STEP = 0.05;

export interface Point {
  x: number;
  y: number;
}

/** Keeps the parts of the store that a walking person would bump into. */
export function obstaclesFrom<T extends Box>(boxes: T[]): T[] {
  return boxes.filter((box) => box.up < BODY_HEIGHT && box.up + box.height > STEP_HEIGHT);
}

/** Moves a body, sliding along anything in the way. */
export function moveBody(from: Point, dx: number, dy: number, obstacles: Rect[], area: Rect): Point {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / LONGEST_STEP));
  let at = from;
  for (let i = 0; i < steps; i++) {
    const next = { x: at.x + dx / steps, y: at.y + dy / steps };
    at = settle(next, at, obstacles, area);
  }
  return at;
}

export function isFree(point: Point, obstacles: Rect[], area: Rect): boolean {
  return insideArea(point, area) && !obstacles.some((obstacle) => gapTo(point, obstacle) < BODY_RADIUS - 1e-6);
}

/** The closest place to `wanted` where a body fits, searching outwards. */
export function nearestFree(wanted: Point, obstacles: Rect[], area: Rect): Point {
  const reach = Math.hypot(area.width, area.depth);
  for (let radius = 0; radius <= reach; radius += 0.1) {
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2;
      const point = { x: wanted.x + Math.cos(angle) * radius, y: wanted.y + Math.sin(angle) * radius };
      if (isFree(point, obstacles, area)) return point;
    }
  }
  return wanted;
}

/** Pushes a body out of whatever it has walked into. */
function settle(next: Point, previous: Point, obstacles: Rect[], area: Rect): Point {
  let { x, y } = clampToArea(next, area);
  // Leaving one obstacle can enter another, as in a corner.
  for (let pass = 0; pass < 3; pass++) {
    for (const obstacle of obstacles) {
      const nearX = clamp(x, obstacle.x, obstacle.x + obstacle.width);
      const nearY = clamp(y, obstacle.y, obstacle.y + obstacle.depth);
      const gap = Math.hypot(x - nearX, y - nearY);
      if (gap >= BODY_RADIUS || gap === 0) continue;
      x = nearX + ((x - nearX) / gap) * BODY_RADIUS;
      y = nearY + ((y - nearY) / gap) * BODY_RADIUS;
    }
  }
  const settled = { x, y };
  return isFree(settled, obstacles, area) ? settled : previous;
}

function gapTo(point: Point, rect: Rect): number {
  return Math.hypot(
    point.x - clamp(point.x, rect.x, rect.x + rect.width),
    point.y - clamp(point.y, rect.y, rect.y + rect.depth),
  );
}

function insideArea(point: Point, area: Rect): boolean {
  const kept = clampToArea(point, area);
  return Math.hypot(kept.x - point.x, kept.y - point.y) < 1e-6;
}

function clampToArea(point: Point, area: Rect): Point {
  return {
    x: clamp(point.x, area.x + BODY_RADIUS, area.x + area.width - BODY_RADIUS),
    y: clamp(point.y, area.y + BODY_RADIUS, area.y + area.depth - BODY_RADIUS),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
