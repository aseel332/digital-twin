import type { Rect } from '../layout/types.ts';
import { BODY_RADIUS, type Point } from './collide.ts';

/** The points to walk past, or nothing if there is no way. */
export type FindRoute = (from: Point, to: Point) => Point[] | undefined;

/** Distance between the places that are tried, in metres. */
const STEP = 0.125;
/** A body needs a little more room than its radius to turn a corner between two of those places. */
const NARROWEST = BODY_RADIUS + 0.03;
/** People keep this far from things if they can, and going closer counts as a longer way. */
const COMFORTABLE = 0.55;
const DISLIKE = 4;

/**
 * Finds ways around everything that stands in an area. The area is divided into
 * small squares once, and every search then goes from square to square, nearest first.
 */
export function routeFinder(obstacles: Rect[], area: Rect): FindRoute {
  const [columns, rows] = [Math.floor(area.width / STEP) + 1, Math.floor(area.depth / STEP) + 1];
  const room = roomAround(obstacles, area, columns, rows);
  const pointAt = (cell: number): Point => ({ x: area.x + (cell % columns) * STEP, y: area.y + Math.floor(cell / columns) * STEP });
  const cellAt = ({ x, y }: Point): number => {
    const [column, row] = [Math.round((x - area.x) / STEP), Math.round((y - area.y) / STEP)];
    // The nearest square can just be too close to something, even if the point itself is not.
    const near = [0, 1, -1].flatMap((down) => [0, 1, -1].map((right) => ({ column: column + right, row: row + down })))
      .filter((each) => each.column >= 0 && each.row >= 0 && each.column < columns && each.row < rows)
      .map((each) => each.row * columns + each.column);
    return near.find((cell) => room[cell]! >= NARROWEST) ?? -1;
  };

  /** The least room anywhere on a straight line. */
  const roomAlong = (from: Point, to: Point): number => {
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (STEP / 2)));
    let least = Infinity;
    for (let i = 0; i <= steps; i++) {
      const column = Math.round((from.x + ((to.x - from.x) * i) / steps - area.x) / STEP);
      const row = Math.round((from.y + ((to.y - from.y) * i) / steps - area.y) / STEP);
      least = Math.min(least, room[row * columns + column] ?? 0);
    }
    return least;
  };

  return (from, to) => {
    const [start, end] = [cellAt(from), cellAt(to)];
    if (start < 0 || end < 0) return undefined;
    const cells = shortestWay(room, columns, start, end);
    if (!cells) return undefined;
    const path = cells.map(pointAt);
    path[0] = from;
    path[path.length === 1 ? 1 : path.length - 1] = to;
    return straightened(path, roomAlong);
  };
}

/** How far each square is from the nearest thing, up to the distance that is comfortable. */
function roomAround(obstacles: Rect[], area: Rect, columns: number, rows: number): Float32Array {
  const room = new Float32Array(columns * rows);
  for (let cell = 0; cell < room.length; cell++) {
    const [x, y] = [(cell % columns) * STEP, Math.floor(cell / columns) * STEP];
    room[cell] = Math.min(COMFORTABLE, x, y, area.width - x, area.depth - y);
  }
  for (const { x, y, width, depth } of obstacles) {
    const range = (low: number, size: number, start: number, count: number): [number, number] =>
      [Math.max(0, Math.floor((low - COMFORTABLE - start) / STEP)), Math.min(count - 1, Math.ceil((low + size + COMFORTABLE - start) / STEP))];
    const [left, right] = range(x, width, area.x, columns);
    const [top, bottom] = range(y, depth, area.y, rows);
    for (let row = top; row <= bottom; row++) {
      for (let column = left; column <= right; column++) {
        const [px, py] = [area.x + column * STEP, area.y + row * STEP];
        const gap = Math.hypot(Math.max(x - px, 0, px - x - width), Math.max(y - py, 0, py - y - depth));
        const cell = row * columns + column;
        room[cell] = Math.min(room[cell]!, gap);
      }
    }
  }
  return room;
}

/** Dijkstra's search: always continues from the place that is nearest so far. */
function shortestWay(room: Float32Array, columns: number, start: number, end: number): number[] | undefined {
  const lengths = new Float32Array(room.length).fill(Infinity);
  const cameFrom = new Int32Array(room.length).fill(-1);
  const waiting = new Nearest();
  lengths[start] = 0;
  waiting.add(start, 0);
  for (let next = waiting.take(); next; next = waiting.take()) {
    const { cell, length } = next;
    if (cell === end) break;
    if (length > lengths[cell]!) continue;
    for (const [right, down] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const column = (cell % columns) + right;
      const other = cell + right + down * columns;
      if (column < 0 || column >= columns || other < 0 || other >= room.length || room[other]! < NARROWEST) continue;
      const tight = Math.max(0, COMFORTABLE - room[other]!) / (COMFORTABLE - NARROWEST);
      const longer = Math.fround(length + STEP * Math.hypot(right, down) * (1 + DISLIKE * tight));
      if (longer >= lengths[other]!) continue;
      lengths[other] = longer;
      cameFrom[other] = cell;
      waiting.add(other, longer);
    }
  }
  if (lengths[end] === Infinity) return undefined;
  const way = [end];
  while (way[0] !== start) way.unshift(cameFrom[way[0]!]!);
  return way;
}

/** Leaves out points wherever the straight line past them is no tighter than the way itself. */
function straightened(path: Point[], roomAlong: (from: Point, to: Point) => number): Point[] {
  const kept = [path[0]!];
  for (let at = 0; at < path.length - 1; ) {
    let furthest = at + 1;
    let tightest = Infinity;
    for (let to = at + 1; to < path.length; to++) {
      tightest = Math.min(tightest, roomAlong(path[to - 1]!, path[to]!));
      if (roomAlong(path[at]!, path[to]!) >= Math.max(tightest, NARROWEST)) furthest = to;
    }
    kept.push(path[furthest]!);
    at = furthest;
  }
  return kept;
}

/** Places to continue from, with the nearest one ready to be taken. */
class Nearest {
  private readonly heap: { cell: number; length: number }[] = [];

  add(cell: number, length: number): void {
    const { heap } = this;
    heap.push({ cell, length });
    for (let at = heap.length - 1; at > 0; ) {
      const above = (at - 1) >> 1;
      if (heap[above]!.length <= heap[at]!.length) break;
      [heap[above], heap[at]] = [heap[at]!, heap[above]!];
      at = above;
    }
  }

  take(): { cell: number; length: number } | undefined {
    const { heap } = this;
    const first = heap[0];
    const last = heap.pop();
    if (heap.length === 0 || !last) return first;
    heap[0] = last;
    for (let at = 0; ; ) {
      const [left, right] = [2 * at + 1, 2 * at + 2];
      let least = at;
      if (left < heap.length && heap[left]!.length < heap[least]!.length) least = left;
      if (right < heap.length && heap[right]!.length < heap[least]!.length) least = right;
      if (least === at) return first;
      [heap[least], heap[at]] = [heap[at]!, heap[least]!];
      at = least;
    }
  }
}
