/** Averages the frame rate over short windows so the number is readable. */
export class FrameRate {
  private frames = 0;
  private elapsed = 0;

  constructor(private readonly windowSeconds = 0.5) {}

  /** Call once per frame. Returns a new reading once per window, else null. */
  tick(seconds: number): number | null {
    this.frames += 1;
    this.elapsed += seconds;
    if (this.elapsed < this.windowSeconds) return null;

    const rate = this.frames / this.elapsed;
    this.frames = 0;
    this.elapsed = 0;
    return rate;
  }
}

/** Fewer frames in a second than this look jerky. */
const SMOOTH = 30;
/** Pages are slow at first, and any computer can be busy for a moment. */
const PATIENCE = 8;

/** Notices when a page keeps running slowly. */
export class SlowWatch {
  private inARow = 0;

  /** Call with every new reading. Returns true once, after enough slow ones in a row. */
  add(rate: number): boolean {
    this.inARow = rate < SMOOTH ? this.inARow + 1 : 0;
    return this.inARow === PATIENCE;
  }
}
