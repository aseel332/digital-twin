import { describe, expect, it } from 'vitest';
import {
  FAST_SPEED,
  stepWalk,
  WALK_SPEED,
  type Move,
  type WalkInput,
  type WalkState,
} from '../../src/player/walk.ts';

const START: WalkState = { x: 13, y: 7.5, velocityX: 0, velocityY: 0 };
const freely: Move = (from, dx, dy) => ({ x: from.x + dx, y: from.y + dy });
const input = (part: Partial<WalkInput>): WalkInput => ({ forward: 0, right: 0, fast: false, ...part });

function walk(from: WalkState, keys: WalkInput, yaw: number, seconds: number, fps = 60): WalkState {
  let state = from;
  for (let i = 0; i < Math.round(seconds * fps); i++) state = stepWalk(state, keys, yaw, 1 / fps, freely);
  return state;
}

const speedOf = (state: WalkState): number => Math.hypot(state.velocityX, state.velocityY);

describe('stepWalk', () => {
  it('stays put without input', () => {
    expect(walk(START, input({}), 0, 1)).toEqual(START);
  });

  it('walks towards the direction faced', () => {
    const ahead = walk(START, input({ forward: 1 }), 0, 1);
    expect(ahead.y).toBeLessThan(START.y - 1);
    expect(ahead.x).toBeCloseTo(START.x);

    const alongX = walk(START, input({ forward: 1 }), -Math.PI / 2, 1);
    expect(alongX.x).toBeGreaterThan(START.x + 1);
    expect(alongX.y).toBeCloseTo(START.y);
  });

  it('steps right of the direction faced', () => {
    const facingAlongX = walk(START, input({ right: 1 }), -Math.PI / 2, 1);
    expect(facingAlongX.y).toBeGreaterThan(START.y + 1);
    expect(facingAlongX.x).toBeCloseTo(START.x);
  });

  it('reaches walking speed, and a higher speed when fast', () => {
    expect(speedOf(walk(START, input({ forward: 1 }), 0, 1))).toBeCloseTo(WALK_SPEED, 2);
    expect(speedOf(walk(START, input({ forward: 1, fast: true }), 0, 1))).toBeCloseTo(FAST_SPEED, 2);
  });

  it('is no faster on a diagonal', () => {
    expect(speedOf(walk(START, input({ forward: 1, right: 1 }), 0, 1))).toBeCloseTo(WALK_SPEED, 2);
  });

  it('covers nearly the same distance at any frame rate', () => {
    const slow = walk(START, input({ forward: 1 }), 0, 2, 30);
    const quick = walk(START, input({ forward: 1 }), 0, 2, 120);
    expect(Math.abs(slow.y - quick.y)).toBeLessThan(0.05);
  });

  it('ends up where the move says, not where it was heading', () => {
    const blocked = stepWalk(START, input({ forward: 1 }), 0, 0.05, (from) => ({ x: from.x, y: from.y }));
    expect(blocked).toMatchObject({ x: START.x, y: START.y });
  });

  it('does not jump after a long pause', () => {
    const moving: WalkState = { ...START, velocityY: -WALK_SPEED };
    const after = stepWalk(moving, input({ forward: 1 }), 0, 60, freely);
    expect(START.y - after.y).toBeLessThan(0.2);
  });
});
