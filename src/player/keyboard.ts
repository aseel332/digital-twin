import type { WalkInput } from './walk';

const FORWARD = ['KeyW', 'ArrowUp'];
const BACK = ['KeyS', 'ArrowDown'];
const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const FAST = ['ShiftLeft', 'ShiftRight'];
const USED = new Set([...FORWARD, ...BACK, ...LEFT, ...RIGHT, ...FAST]);

/** Tracks which movement keys are held down. */
export class Keyboard {
  private readonly held = new Set<string>();

  constructor(target: Window) {
    target.addEventListener('keydown', (event) => {
      if (USED.has(event.code)) this.held.add(event.code);
    });
    target.addEventListener('keyup', (event) => this.held.delete(event.code));
    // Key releases are missed while the window is in the background.
    target.addEventListener('blur', () => this.release());
  }

  release(): void {
    this.held.clear();
  }

  read(): WalkInput {
    return {
      forward: this.axis(FORWARD, BACK),
      right: this.axis(RIGHT, LEFT),
      fast: this.any(FAST),
    };
  }

  private axis(positive: string[], negative: string[]): number {
    return Number(this.any(positive)) - Number(this.any(negative));
  }

  private any(codes: string[]): boolean {
    return codes.some((code) => this.held.has(code));
  }
}
