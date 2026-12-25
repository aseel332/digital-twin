import { describe, expect, it } from 'vitest';
import { FAST_SPEED, stepWalk, WALK_SPEED, type WalkInput, type WalkState } from '../../src/player/walk';

const BOUNDS = { minX: 0, maxX: 26, minZ: 0, maxZ: 15 };
const CENTRE: WalkState = { x: 13, z: 7.5, velocityX: 0, velocityZ: 0 };
const input = (part: Partial<WalkInput>): WalkInput => ({ forward: 0, right: 0, fast: false, ...part });

function walk(from: WalkState, keys: WalkInput, yaw: number, seconds: number, fps = 60): WalkState {
  let state = from;
  for (let i = 0; i < Math.round(seconds * fps); i++) state = stepWalk(state, keys, yaw, 1 / fps, BOUNDS);
  return state;
}

const speedOf = (state: WalkState): number => Math.hypot(state.velocityX, state.velocityZ);

describe('stepWalk', () => {
  it('stays put without input', () => {
    expect(walk(CENTRE, input({}), 0, 1)).toEqual(CENTRE);
  });

  it('walks towards the direction faced', () => {
    const ahead = walk(CENTRE, input({ forward: 1 }), 0, 1);
    expect(ahead.z).toBeLessThan(CENTRE.z - 1);
    expect(ahead.x).toBeCloseTo(CENTRE.x);

    const intoStore = walk(CENTRE, input({ forward: 1 }), -Math.PI / 2, 1);
    expect(intoStore.x).toBeGreaterThan(CENTRE.x + 1);
    expect(intoStore.z).toBeCloseTo(CENTRE.z);
  });

  it('steps right of the direction faced', () => {
    const facingIntoStore = walk(CENTRE, input({ right: 1 }), -Math.PI / 2, 1);
    expect(facingIntoStore.z).toBeGreaterThan(CENTRE.z + 1);
    expect(facingIntoStore.x).toBeCloseTo(CENTRE.x);
  });

  it('reaches walking speed, and a higher speed when fast', () => {
    expect(speedOf(walk(CENTRE, input({ forward: 1 }), 0, 1))).toBeCloseTo(WALK_SPEED, 2);
    expect(speedOf(walk(CENTRE, input({ forward: 1, fast: true }), 0, 1))).toBeCloseTo(FAST_SPEED, 2);
  });

  it('is no faster on a diagonal', () => {
    expect(speedOf(walk(CENTRE, input({ forward: 1, right: 1 }), 0, 1))).toBeCloseTo(WALK_SPEED, 2);
  });

  it('covers nearly the same distance at any frame rate', () => {
    const slow = walk(CENTRE, input({ forward: 1 }), 0, 2, 30);
    const quick = walk(CENTRE, input({ forward: 1 }), 0, 2, 120);
    expect(Math.abs(slow.z - quick.z)).toBeLessThan(0.05);
  });

  it('never leaves the floor', () => {
    const far = walk(CENTRE, input({ forward: 1, right: 1, fast: true }), 0, 30);
    expect(far.x).toBe(BOUNDS.maxX);
    expect(far.z).toBe(BOUNDS.minZ);
  });

  it('does not jump after a long pause', () => {
    const moving: WalkState = { ...CENTRE, velocityZ: -WALK_SPEED };
    const after = stepWalk(moving, input({ forward: 1 }), 0, 60, BOUNDS);
    expect(CENTRE.z - after.z).toBeLessThan(0.2);
  });
});
