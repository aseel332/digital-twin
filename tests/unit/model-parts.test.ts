import { type BufferGeometry, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { moulded, type Section } from '../../src/world/model-parts.ts';

/** How much a closed model holds. It is below zero if its faces are inside out. */
function volumeOf(model: BufferGeometry): number {
  const { position } = model.attributes;
  const corners = model.index ? [...model.index.array] : Array.from({ length: position!.count }, (_, i) => i);
  const at = (i: number): Vector3 => new Vector3().fromBufferAttribute(position as never, corners[i]!);
  let volume = 0;
  for (let i = 0; i < corners.length; i += 3) volume += at(i).dot(at(i + 1).cross(at(i + 2))) / 6;
  return volume;
}

const straight: Section[] = [0, 0.5, 1].map((at) => ({ at, middle: 0.3, width: 0.4, thick: 0.2 }));

describe('moulded', () => {
  it.each(['y', 'up'] as const)('is closed and has its outside on the outside, along %s', (along) => {
    // An ellipse of 0.4 by 0.2 over a length of 1, drawn with straight edges.
    const [fine, coarse] = [true, false].map((detailed) => volumeOf(moulded(straight, along, { square: 2, detailed })));
    const exact = Math.PI * 0.2 * 0.1;
    expect(fine).toBeGreaterThan(exact * 0.98);
    expect(fine).toBeLessThan(exact);
    expect(coarse).toBeGreaterThan(exact * 0.9);
  });

  it('goes through all its sections, and is squarer if asked', () => {
    const tank: Section[] = [{ at: 0, middle: 0, width: 0.1, thick: 0.1 }, { at: 0.2, middle: 0.05, width: 0.3, thick: 0.2 }, { at: 0.5, middle: 0, width: 0.2, thick: 0.1 }];
    const model = moulded(tank, 'y', { detailed: true });
    model.computeBoundingBox();
    const { min, max } = model.boundingBox!;
    expect([min.z, max.z]).toEqual([0, 0.5]);
    expect(max.x - min.x).toBeGreaterThan(0.299);
    expect(max.x - min.x).toBeLessThan(0.32);
    expect(volumeOf(moulded(straight, 'y', { square: 6, detailed: true }))).toBeGreaterThan(volumeOf(moulded(straight, 'y', { square: 2, detailed: true })) * 1.15);
  });
});
