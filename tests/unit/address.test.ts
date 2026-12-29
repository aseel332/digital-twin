import { describe, expect, it } from 'vitest';
import { readAddress, withChoice } from '../../src/ui/address.ts';

describe('readAddress', () => {
  it('opens the whole store by default', () => {
    expect(readAddress('')).toEqual({ scene: 'store', camera: null, tour: false, quality: null, empty: false, seed: 1, load: null });
  });

  it('reads every setting', () => {
    expect(readAddress('?scene=truck&camera=aisle&tour&quality=low&empty&seed=7&load=shifted')).toEqual({
      scene: 'truck',
      camera: 'aisle',
      tour: true,
      quality: 'low',
      empty: true,
      seed: 7,
      load: 'shifted',
    });
  });

  it('ignores a seed that is not a number above zero', () => {
    for (const seed of ['random', '0', '-4', '']) expect(readAddress(`?seed=${seed}`).seed, seed).toBe(1);
  });
});

describe('withChoice', () => {
  it('replaces a scene with a camera, and keeps the settings', () => {
    expect(withChoice('?scene=truck&quality=low', 'camera', 'aisle')).toBe('quality=low&camera=aisle');
  });

  it('changes the load of the truck without leaving the scene', () => {
    expect(withChoice('?scene=truck&load=tidy&seed=3', 'load', 'shifted')).toBe('scene=truck&seed=3&load=shifted');
    expect(withChoice('?scene=truck&load=tidy', 'scene', 'crate-3')).toBe('load=tidy&scene=crate-3');
  });

  it('starts and leaves the tour, which belongs to the whole store', () => {
    expect(withChoice('?scene=truck&seed=3', 'tour', 'on')).toBe('seed=3&tour=on');
    expect(withChoice('?tour&seed=3', 'camera', 'aisle')).toBe('seed=3&camera=aisle');
    expect(withChoice('?tour=on&quality=low', 'camera', '')).toBe('quality=low');
  });

  it('changes the quality of whatever is open', () => {
    expect(withChoice('?tour=on', 'quality', 'medium')).toBe('tour=on&quality=medium');
    expect(withChoice('?scene=truck&quality=low', 'quality', '')).toBe('scene=truck');
  });

  it('goes back to the whole store when nothing is chosen', () => {
    expect(withChoice('?camera=aisle&quality=low', 'camera', '')).toBe('quality=low');
  });
});
