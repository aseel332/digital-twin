import { describe, expect, it } from 'vitest';
import { FrameRate, SlowWatch } from '../../src/ui/frame-rate';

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

describe('SlowWatch', () => {
  it('speaks up once, when the page stays slow', () => {
    const watch = new SlowWatch();
    const heard = Array.from({ length: 30 }, () => watch.add(20));
    expect(heard.filter(Boolean)).toHaveLength(1);
    expect(heard.indexOf(true)).toBeGreaterThan(4);
  });

  it('forgives a slow moment, and says nothing at a normal speed', () => {
    const watch = new SlowWatch();
    const rates = Array.from({ length: 60 }, (_, i) => (i % 6 === 0 ? 40 : 12));
    expect(rates.some((rate) => watch.add(rate))).toBe(false);
    expect(Array.from({ length: 60 }, () => watch.add(60)).some(Boolean)).toBe(false);
  });
});
