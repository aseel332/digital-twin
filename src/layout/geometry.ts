import type { Box, Rect } from './types.ts';

/** Ignores rounding errors, so touching objects don't count as overlapping. */
const TOLERANCE = 1e-6;

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return (
    a.x + a.width > b.x + TOLERANCE &&
    b.x + b.width > a.x + TOLERANCE &&
    a.y + a.depth > b.y + TOLERANCE &&
    b.y + b.depth > a.y + TOLERANCE
  );
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return rectsOverlap(a, b) && a.up + a.height > b.up + TOLERANCE && b.up + b.height > a.up + TOLERANCE;
}

export function rectContains(outer: Rect, x: number, y: number): boolean {
  return x >= outer.x && x <= outer.x + outer.width && y >= outer.y && y <= outer.y + outer.depth;
}

export function boxContains(outer: Box, inner: Box): boolean {
  return (
    inner.x >= outer.x - TOLERANCE &&
    inner.y >= outer.y - TOLERANCE &&
    inner.up >= outer.up - TOLERANCE &&
    inner.x + inner.width <= outer.x + outer.width + TOLERANCE &&
    inner.y + inner.depth <= outer.y + outer.depth + TOLERANCE &&
    inner.up + inner.height <= outer.up + outer.height + TOLERANCE
  );
}

export function expandRect(rect: Rect, margin: number): Rect {
  return {
    x: rect.x - margin,
    y: rect.y - margin,
    width: rect.width + 2 * margin,
    depth: rect.depth + 2 * margin,
  };
}

/** The part of a rectangle that lies inside another. They must overlap. */
export function cropRect(rect: Rect, to: Rect): Rect {
  const x = Math.max(rect.x, to.x);
  const y = Math.max(rect.y, to.y);
  return {
    x,
    y,
    width: Math.min(rect.x + rect.width, to.x + to.width) - x,
    depth: Math.min(rect.y + rect.depth, to.y + to.depth) - y,
  };
}

export function centreOf(rect: Rect): { x: number; y: number } {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.depth / 2 };
}
