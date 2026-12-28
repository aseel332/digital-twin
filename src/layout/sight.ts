import { isInFront } from './front.ts';
import type { Box, Facing, Position } from './types.ts';

/** Somewhere that things are kept: a rack bay, a pallet, or one thing that stands by itself. */
export interface Spot {
  id: string;
  /** Everything here stays inside this space. */
  box: Box;
  /** The only side that is open, for rack bays with panels. */
  facing?: Facing;
}

/** A solid upright sheet that hides whatever is behind it. */
export interface Screen {
  /** Whether it runs along x or y, and where it is on the other axis. */
  along: 'x' | 'y';
  at: number;
  from: number;
  to: number;
  up: number;
  top: number;
}

/** Paper signs hang a little in front of a bay, so they can be seen from just beside it. */
const PAPER_ROOM = 0.02;
/** Smaller sheets hide too little to be worth checking. */
const SMALLEST = 1;

/** The walls and rack panels that are large enough to hide a whole spot. */
export function screensFrom(boxes: Box[]): Screen[] {
  return boxes
    .filter(({ width, depth, height }) => Math.max(width, depth) >= SMALLEST && height >= SMALLEST)
    .map(({ x, y, up, width, depth, height }): Screen => {
      const top = up + height;
      return width >= depth
        ? { along: 'x', at: y + depth / 2, from: x, to: x + width, up, top }
        : { along: 'y', at: x + width / 2, from: y, to: y + depth, up, top };
    });
}

/** Whether nothing at a spot can be seen from `eye`. When in doubt, it can. */
export function isHidden({ box, facing }: Spot, eye: Position, screens: Screen[]): boolean {
  // A bay is closed at the back and sides, so only someone in front of it can look in.
  if (facing && eye.up <= box.up + box.height && !isInFront(box, facing, eye, PAPER_ROOM)) return true;
  const corners = [box.x, box.x + box.width].flatMap((x) =>
    [box.y, box.y + box.depth].flatMap((y) => [box.up, box.up + box.height].map((up) => ({ x, y, up }))),
  );
  // If one sheet hides every corner, it hides everything between them too.
  return screens.some((screen) => corners.every((corner) => isBehind(corner, eye, screen)));
}

/** Whether a straight line from `eye` to a point goes through a sheet. */
function isBehind(point: Position, eye: Position, { along, at, from, to, up, top }: Screen): boolean {
  const [across, other] = along === 'x' ? (['y', 'x'] as const) : (['x', 'y'] as const);
  const share = (at - eye[across]) / (point[across] - eye[across]);
  if (!(share > 0 && share <= 1 + 1e-6)) return false;
  const [place, height] = [eye[other] + share * (point[other] - eye[other]), eye.up + share * (point.up - eye.up)];
  return place >= from && place <= to && height >= up && height <= top;
}

/** From `eye` to the nearest part of a spot. */
export function distanceTo({ box }: Spot, eye: Position): number {
  const gap = (value: number, low: number, size: number): number => Math.max(low - value, 0, value - low - size);
  return Math.hypot(gap(eye.x, box.x, box.width), gap(eye.y, box.y, box.depth), gap(eye.up, box.up, box.height));
}
