import { Euler, type PerspectiveCamera } from 'three/webgpu';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import type { OpenScene } from '../layout/open-scene.ts';
import { moveBody, obstaclesFrom, type Point } from './collide.ts';
import { Keyboard } from './keyboard.ts';
import { EYE_HEIGHT, startingView } from './viewpoint.ts';
import { stepWalk, type Move, type WalkState } from './walk.ts';

const STANDING_STILL = { forward: 0, right: 0, fast: false } as const;

/** First-person walker: the mouse looks around and the keyboard moves. */
export class Player {
  private readonly controls: PointerLockControls;
  private readonly keyboard = new Keyboard(window);
  private readonly facing = new Euler(0, 0, 0, 'YXZ');
  private readonly move: Move;
  private state: WalkState;

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly element: HTMLElement,
    scene: OpenScene,
  ) {
    const obstacles = obstaclesFrom(scene.blocks);
    this.move = (from, dx, dy) => moveBody(from, dx, dy, obstacles, scene.area);
    this.controls = new PointerLockControls(camera, element);

    const { from, to } = startingView(scene);
    this.state = { ...from, velocityX: 0, velocityY: 0 };
    this.placeCamera();
    camera.rotation.order = 'YXZ';
    camera.lookAt(to.x, to.up, to.y);
  }

  get position(): Point {
    return this.state;
  }

  /** Captures the mouse. Must be called from a click. */
  start(): void {
    // Failures are reported by onStartFailed. Some browsers also reject a promise.
    Promise.resolve(this.element.requestPointerLock()).catch(() => {});
  }

  /** Browsers refuse to capture the mouse again for about a second after Esc. */
  onStartFailed(listener: () => void): void {
    this.element.ownerDocument.addEventListener('pointerlockerror', listener);
  }

  onActiveChange(listener: (active: boolean) => void): void {
    this.controls.addEventListener('lock', () => listener(true));
    this.controls.addEventListener('unlock', () => {
      this.keyboard.release();
      listener(false);
    });
  }

  /** Clicks while walking, which are always at the middle of the picture. */
  onClick(listener: () => void): void {
    this.element.ownerDocument.addEventListener('mousedown', (event) => {
      if (this.controls.isLocked && event.button === 0) listener();
    });
  }

  update(seconds: number): void {
    const input = this.controls.isLocked ? this.keyboard.read() : STANDING_STILL;
    this.facing.setFromQuaternion(this.camera.quaternion);
    this.state = stepWalk(this.state, input, this.facing.y, seconds, this.move);
    this.placeCamera();
  }

  private placeCamera(): void {
    this.camera.position.set(this.state.x, EYE_HEIGHT, this.state.y);
  }
}
