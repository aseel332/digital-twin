import { describe, expect, it } from 'vitest';
import { FrameRate } from '../../src/ui/frame-rate';

describe('FrameRate', () => {
  it('reports once per window', () => {
    const rate = new FrameRate(0.5);
    const readings = Array.from({ length: 64 }, () => rate.tick(1 / 64)).filter((r) => r !== null);
    expect(readings).toEqual([64, 64]);
  });

  it('averages uneven frames', () => {
    const rate = new FrameRate(0.5);
    expect(rate.tick(0.125)).toBeNull();
    expect(rate.tick(0.375)).toBe(4);
  });
});
