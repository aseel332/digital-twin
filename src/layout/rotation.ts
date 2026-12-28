import type { Position, Rotation } from './types.ts';

/** Turns something that already lies some way further around, anticlockwise from above, in radians. */
export function turnedBy({ x, y, up, w }: Rotation, turn: number): Rotation {
  const [sin, cos] = [Math.sin(turn / 2), Math.cos(turn / 2)];
  return { x: cos * x + sin * y, y: cos * y - sin * x, up: cos * up + sin * w, w: cos * w - sin * up };
}

/** Something that hangs crooked: tipped sideways like a picture on a wall, and then turned to face the right way. */
export function crooked(tip: number, turn: number): Rotation {
  return turnedBy({ x: 0, y: Math.sin(tip / 2), up: 0, w: Math.cos(tip / 2) }, turn);
}

/** Straight up, facing higher y. */
export const UPRIGHT: Rotation = { x: 0, y: 0, up: 0, w: 1 };

/** Where a point of something ends up when the whole thing is turned around its own origin. */
export function turnPoint({ x: a, y: b, up: c, w }: Rotation, { x, y, up }: Position): Position {
  // The plan's axes are left-handed, so this is worked out in Three.js's order: x, up, y.
  const [tx, tUp, tY] = [2 * (c * y - b * up), 2 * (b * x - a * y), 2 * (a * up - c * x)];
  return {
    x: x + w * tx + (c * tY - b * tUp),
    up: up + w * tUp + (b * tx - a * tY),
    y: y + w * tY + (a * tUp - c * tx),
  };
}

/** One turn after another: `inner` first. */
export function combined(outer: Rotation, inner: Rotation): Rotation {
  const { x: a, up: b, y: c, w: d } = outer;
  const { x: e, up: f, y: g, w: h } = inner;
  return {
    x: d * e + a * h + b * g - c * f,
    up: d * f - a * g + b * h + c * e,
    y: d * g + a * f - b * e + c * h,
    w: d * h - a * e - b * f - c * g,
  };
}

/** How far around it faces, in radians. For things that lie on their side, this is only a rough direction. */
export function turnOf({ x, y, up, w }: Rotation): number {
  return Math.atan2(2 * (w * up + x * y), 1 - 2 * (up * up + x * x));
}
