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
