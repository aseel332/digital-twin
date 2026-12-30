import { rectsOverlap } from '../../src/layout/geometry.ts';
import type { Box, Position, Rect, Size } from '../../src/layout/types.ts';

/** Something to pack, as if it were a box. */
export interface Piece {
  id: string;
  size: Size;
  weight: number;
  /** The most weight it can carry on top. */
  carries: number;
  /** For things that are open at the top: how thick their rim is. Nothing may be put down on what is inside. */
  rim?: number;
  /** For crates whose foot fits into the rim of another of the same type: how deep it goes in, and how much narrower it is on each side. */
  foot?: { type: string; into: number; inset: number };
}

/** Where a piece was put. The box is already turned. */
export interface Packed {
  piece: Piece;
  box: Box;
  /** Whether its width lies along y instead of x. */
  sideways: boolean;
  /** The crate whose rim its foot is in. */
  within?: Packed;
}

/** How someone packs. */
export interface Way {
  /** Space to leave between neighbours. */
  gap: number;
  /** The highest that anything may reach. */
  top: number;
  /** The least share of a piece that must have something below it. */
  support: number;
  /** Whether to think about what the things below can carry. */
  careful: boolean;
  /** Which of the free places is best: the one with the lowest score. */
  score: (box: Box, piece: Piece) => number;
}

/** Things at almost the same height hold a piece up together. */
const LEVEL = 0.006;
/** Support is checked at this many places along each side of a piece. */
const CHECKS = 7;
/** How far from its edge the balance point of a piece must be held up, as a share of its size. */
const STEADY = 0.2;

/**
 * Packs things one by one, in the given order, each in the best place that is
 * left. Places are tried in the corners between what is already there. Leaves
 * out whatever doesn't fit.
 */
export function pack(pieces: Piece[], space: Box, way: Way): Packed[] {
  const packed: Packed[] = [];
  /** Weight that each piece already carries. */
  const load = new Map<Packed, number>();
  for (const piece of pieces) {
    let best: { place: Packed; score: number; below: Packed[] } | undefined;
    for (const sideways of [false, true]) {
      const { width: long, depth: short, height } = piece.size;
      const [width, depth] = sideways ? [short, long] : [long, short];
      for (const { x, y } of corners(packed, space, width, depth, way.gap)) {
        const area = { x, y, width, depth };
        if (x < space.x - 1e-9 || y < space.y - 1e-9 || x + width > space.x + space.width + 1e-9 || y + depth > space.y + space.depth + 1e-9) continue;
        const under = packed.filter(({ box }) => rectsOverlap(expandedBy(box, way.gap - 0.001), area));
        // Someone careless doesn't push crates into each other.
        const within = way.careful ? crateBelow(piece, area, under) : undefined;
        const up = within ? topOf(within) - piece.foot!.into : Math.max(space.up, ...under.map(topOf));
        const box = { ...area, up, height };
        if (up + height > space.up + way.top) continue;
        const score = way.score(box, piece);
        if (best && score >= best.score) continue;
        const below = within ? [within] : under.filter((each) => topOf(each) > up - LEVEL && rectsOverlap(each.box, area));
        if (up > space.up + 1e-9 && !within && !isSteady(area, below, way.support, way.careful ? piece.foot?.inset : 0)) continue;
        if (way.careful && !canCarry(below, piece.weight, packed, load)) continue;
        best = { place: { piece, box, sideways, ...(within && { within }) }, score, below };
      }
    }
    if (!best) continue;
    packed.push(best.place);
    load.set(best.place, 0);
    addWeight(best.below, piece.weight, packed, load);
  }
  return packed;
}

function topOf({ box }: Packed): number {
  return box.up + box.height;
}

/** The crate of the same type straight below, if nothing next to it is in the way. */
function crateBelow({ foot }: Piece, area: Rect, under: Packed[]): Packed | undefined {
  const same = (one: number, other: number): boolean => Math.abs(one - other) < 1e-6;
  return foot && under.find((each) => {
    const { piece, box } = each;
    return piece.foot?.type === foot.type &&
      same(box.x, area.x) && same(box.y, area.y) && same(box.width, area.width) && same(box.depth, area.depth) &&
      under.every((other) => other === each || topOf(other) <= topOf(each) - foot.into + 1e-9);
  });
}

/** Every place where a piece would touch two walls or neighbours, or sit exactly on top of something. */
function corners(packed: Packed[], space: Box, width: number, depth: number, gap: number): { x: number; y: number }[] {
  const along = new Set([space.x + gap, space.x + space.width - gap - width]);
  const across = new Set([space.y + gap, space.y + space.depth - gap - depth]);
  for (const { box } of packed) {
    for (const x of [box.x, box.x + box.width + gap, box.x + box.width - width, box.x - gap - width]) along.add(x);
    for (const y of [box.y, box.y + box.depth + gap, box.y + box.depth - depth, box.y - gap - depth]) across.add(y);
  }
  const distinct = (values: Set<number>): number[] =>
    [...values].sort((a, b) => a - b).filter((value, i, all) => i === 0 || value - all[i - 1]! > 0.003);
  return distinct(along).flatMap((x) => distinct(across).map((y) => ({ x, y })));
}

/** Whether enough of a piece rests on something, on both sides of its middle. `inset` is how much narrower its foot is on each side. */
function isSteady(area: Rect, below: Packed[], least: number, inset = 0): boolean {
  const held: Position[] = [];
  let count = 0;
  for (let i = 0; i < CHECKS; i++) {
    for (let j = 0; j < CHECKS; j++) {
      const [x, y] = [(i + 0.5) / CHECKS - 0.5, (j + 0.5) / CHECKS - 0.5];
      const point = { x: area.x + (x + 0.5) * area.width, y: area.y + (y + 0.5) * area.depth };
      const holder = below.find(({ box }) => rectsOverlap(box, { ...point, width: 0.001, depth: 0.001 }));
      if (!holder) continue;
      count++;
      held.push({ x, y, up: 0 });
    }
  }
  if (count < least * CHECKS ** 2) return false;
  const reaches = (axis: 'x' | 'y'): boolean => held.some((point) => point[axis] < -STEADY) && held.some((point) => point[axis] > STEADY);
  return reaches('x') && reaches('y') && below.every(({ box, piece }) => piece.rim === undefined || restsOnRim(expandedBy(area, -inset), box, piece.rim));
}

/** Something on an open crate has to reach both of two opposite rims. Otherwise it would drop in. */
function restsOnRim(area: Rect, crate: Rect, rim: number): boolean {
  const spans = (from: number, length: number, crateFrom: number, crateLength: number): boolean =>
    from < crateFrom + rim && from + length > crateFrom + crateLength - rim;
  // It can also rest on one rim and on something else on the other side.
  const leaves = (from: number, length: number, crateFrom: number, crateLength: number): boolean =>
    from < crateFrom - rim || from + length > crateFrom + crateLength + rim;
  return (
    spans(area.x, area.width, crate.x, crate.width) || spans(area.y, area.depth, crate.y, crate.depth) ||
    (leaves(area.x, area.width, crate.x, crate.width) && leaves(area.y, area.depth, crate.y, crate.depth))
  );
}

/** What a piece rests on. */
function restsOn({ box, within }: Packed, packed: Packed[]): Packed[] {
  if (within) return [within];
  return packed.filter((each) => Math.abs(topOf(each) - box.up) < LEVEL && rectsOverlap(each.box, box));
}

/** Weight is shared equally between the things that hold it up, and goes all the way down to the floor. */
function canCarry(below: Packed[], weight: number, packed: Packed[], load: Map<Packed, number>): boolean {
  return below.every((each) => {
    const share = weight / below.length;
    return load.get(each)! + share <= each.piece.carries && canCarry(restsOn(each, packed), share, packed, load);
  });
}

function addWeight(below: Packed[], weight: number, packed: Packed[], load: Map<Packed, number>): void {
  for (const each of below) {
    const share = weight / below.length;
    load.set(each, load.get(each)! + share);
    addWeight(restsOn(each, packed), share, packed, load);
  }
}

function expandedBy(rect: Rect, by: number): Rect {
  return { x: rect.x - by, y: rect.y - by, width: rect.width + 2 * by, depth: rect.depth + 2 * by };
}
