/** Walking maths, kept free of Three.js and the browser so it is easy to test. */

export interface WalkInput {
  /** 1 is forward, -1 is backward. */
  forward: number;
  /** 1 is right, -1 is left. */
  right: number;
  fast: boolean;
}

export interface WalkState {
  x: number;
  z: number;
  velocityX: number;
  velocityZ: number;
}

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Metres per second. */
export const WALK_SPEED = 1.4;
export const FAST_SPEED = 3.5;

/** How quickly the walker reaches full speed; higher feels snappier. */
const RESPONSE = 12;
/** Longest step in seconds, so a stalled tab doesn't cause a jump. */
const MAX_STEP = 0.1;

/**
 * Moves the walker by one frame. `yaw` is the direction faced in radians:
 * 0 looks along -z, and positive values turn left, as in Three.js.
 */
export function stepWalk(
  state: WalkState,
  input: WalkInput,
  yaw: number,
  seconds: number,
  bounds: Bounds,
): WalkState {
  const dt = Math.min(Math.max(seconds, 0), MAX_STEP);

  // Without this, walking diagonally would be about 40% faster.
  const length = Math.max(Math.hypot(input.forward, input.right), 1);
  const speed = input.fast ? FAST_SPEED : WALK_SPEED;
  const forward = (input.forward / length) * speed;
  const right = (input.right / length) * speed;

  const targetX = -Math.sin(yaw) * forward + Math.cos(yaw) * right;
  const targetZ = -Math.cos(yaw) * forward - Math.sin(yaw) * right;

  // Exponential smoothing behaves the same at any frame rate.
  const blend = 1 - Math.exp(-RESPONSE * dt);
  const velocityX = state.velocityX + (targetX - state.velocityX) * blend;
  const velocityZ = state.velocityZ + (targetZ - state.velocityZ) * blend;

  return {
    x: clamp(state.x + velocityX * dt, bounds.minX, bounds.maxX),
    z: clamp(state.z + velocityZ * dt, bounds.minZ, bounds.maxZ),
    velocityX,
    velocityZ,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
