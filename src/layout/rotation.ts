import type { Rotation } from './types.ts';

/** Turns something that already lies some way further around, anticlockwise from above, in radians. */
export function turnedBy({ x, y, up, w }: Rotation, turn: number): Rotation {
  const [sin, cos] = [Math.sin(turn / 2), Math.cos(turn / 2)];
  return { x: cos * x + sin * y, y: cos * y - sin * x, up: cos * up + sin * w, w: cos * w - sin * up };
}

/** Something that hangs crooked: tipped sideways like a picture on a wall, and then turned to face the right way. */
export function crooked(tip: number, turn: number): Rotation {
  return turnedBy({ x: 0, y: Math.sin(tip / 2), up: 0, w: Math.cos(tip / 2) }, turn);
}
