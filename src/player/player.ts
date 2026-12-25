import { Euler, type PerspectiveCamera } from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { Keyboard } from './keyboard';
import { stepWalk, type Bounds, type WalkState } from './walk';

/** Eye height in metres for a person about 1.7 m tall. */
export const EYE_HEIGHT = 1.6;

const STANDING_STILL = { forward: 0, right: 0, fast: false } as const;

export interface Spawn {
  x: number;
  z: number;
  /** Direction faced in radians; 0 looks along -z. */
  yaw: number;
}

/** First-person walker: the mouse looks around and the keyboard moves. */
export class Player {
  private readonly controls: PointerLockControls;
  private readonly keyboard = new Keyboard(window);
  private readonly facing = new Euler(0, 0, 0, 'YXZ');
  private state: WalkState;

  constructor(
    private readonly camera: PerspectiveCamera,
    element: HTMLElement,
    private readonly bounds: Bounds,
    spawn: Spawn,
  ) {
    this.controls = new PointerLockControls(camera, element);
    this.state = { x: spawn.x, z: spawn.z, velocityX: 0, velocityZ: 0 };
    camera.rotation.set(0, spawn.yaw, 0, 'YXZ');
    camera.position.set(spawn.x, EYE_HEIGHT, spawn.z);
  }

  get position(): { x: number; z: number } {
    return this.state;
  }

  /** Captures the mouse. Must be called from a click. */
  start(): void {
    this.controls.lock();
  }

  onActiveChange(listener: (active: boolean) => void): void {
    this.controls.addEventListener('lock', () => listener(true));
    this.controls.addEventListener('unlock', () => {
      this.keyboard.release();
      listener(false);
    });
  }

  update(seconds: number): void {
    const input = this.controls.isLocked ? this.keyboard.read() : STANDING_STILL;
    this.facing.setFromQuaternion(this.camera.quaternion);
    this.state = stepWalk(this.state, input, this.facing.y, seconds, this.bounds);
    this.camera.position.set(this.state.x, EYE_HEIGHT, this.state.z);
  }
}
