import { describe, expect, it } from 'vitest';
import { readAddress, withChoice } from '../../src/ui/address.ts';

describe('readAddress', () => {
  it('opens the whole store by default', () => {
    expect(readAddress('')).toEqual({ scene: 'store', camera: null, quality: null, empty: false });
  });

  it('reads every setting', () => {
    expect(readAddress('?scene=truck&camera=aisle&quality=low&empty')).toEqual({
      scene: 'truck',
      camera: 'aisle',
      quality: 'low',
      empty: true,
    });
  });
});

describe('withChoice', () => {
  it('replaces a scene with a camera, and keeps the settings', () => {
    expect(withChoice('?scene=truck&quality=low', 'camera', 'aisle')).toBe('quality=low&camera=aisle');
  });

  it('goes back to the whole store when nothing is chosen', () => {
    expect(withChoice('?camera=aisle&quality=low', 'camera', '')).toBe('quality=low');
  });
});
