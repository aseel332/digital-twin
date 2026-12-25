import type { OpenScene, View } from '../layout/open-scene.ts';
import type { Block } from '../layout/blocks.ts';
import { nearestFree, obstaclesFrom, type Point } from './collide.ts';

/** Eye height in metres for a person about 1.7 m tall. */
export const EYE_HEIGHT = 1.6;

/** A view needs this much clear space ahead, or one surface fills the screen. */
export const CLEAR_VIEW = 1.5;
/** If the nearest free spot is further than this, the view isn't the one intended. */
const LONGEST_SHIFT = 0.5;

/** Picks the first of the scene's views that has room to stand and see. */
export function startingView(scene: OpenScene): View {
  const obstacles = obstaclesFrom(scene.blocks);
  const options = scene.views.map((view) => {
    const from = nearestFree(view.from, obstacles, scene.area);
    const dx = from.x - view.from.x;
    const dy = from.y - view.from.y;
    const settled = { from, to: { ...view.to, x: view.to.x + dx, y: view.to.y + dy } };
    return { view: settled, shift: Math.hypot(dx, dy), clear: clearDistance(settled, scene.blocks) };
  });
  const good = options.find((option) => option.shift <= LONGEST_SHIFT && option.clear >= CLEAR_VIEW);
  const best = good ?? options.sort((a, b) => b.clear - a.clear)[0];
  if (!best) throw new Error(`"${scene.id}" has no views`);
  return best.view;
}

/** How far ahead the first eye-level surface is. */
export function clearDistance({ from, to }: View, blocks: Block[]): number {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const direction = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const distances = blocks
    .filter((block) => block.up < EYE_HEIGHT && block.up + block.height > EYE_HEIGHT)
    .map((block) => distanceTo(from, direction, block));
  return Math.min(Infinity, ...distances);
}

/** Distance along a ray to a block, or Infinity if it misses. */
function distanceTo(from: Point, direction: Point, block: Block): number {
  let enter = 0;
  let leave = Infinity;
  for (const [start, heading, low, high] of [
    [from.x, direction.x, block.x, block.x + block.width],
    [from.y, direction.y, block.y, block.y + block.depth],
  ] as const) {
    if (Math.abs(heading) < 1e-9) {
      if (start <= low || start >= high) return Infinity;
      continue;
    }
    const [near, far] = [(low - start) / heading, (high - start) / heading].sort((a, b) => a - b);
    enter = Math.max(enter, near!);
    leave = Math.min(leave, far!);
  }
  return enter < leave ? enter : Infinity;
}
