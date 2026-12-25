import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three/webgpu';
import { glow } from '../../src/world/lighting.ts';
import { boxesGeometry, pipeGeometry, rodGeometry } from '../../src/world/shapes.ts';

function bounds(geometry: BufferGeometry): { min: number[]; max: number[] } {
  geometry.computeBoundingBox();
  const round = (values: number[]) => values.map((value) => Number(value.toFixed(3)));
  return { min: round(geometry.boundingBox!.min.toArray()), max: round(geometry.boundingBox!.max.toArray()) };
}

describe('boxesGeometry', () => {
  const left = { x: 1, y: 2, up: 0, width: 2, depth: 0.1, height: 3 };
  const right = { ...left, x: 3 };

  it('puts plan x, y and up at Three.js x, z and y', () => {
    expect(bounds(boxesGeometry([left, right]))).toEqual({ min: [1, 0, 2], max: [5, 3, 2.1] });
  });

  it('lays textures out in metres, so neighbouring pieces join up', () => {
    const { position, normal, uv } = boxesGeometry([left, right]).attributes;
    let checked = 0;
    for (let i = 0; i < position!.count; i++) {
      if (Math.abs(normal!.getZ(i)) < 0.5) continue;
      expect(uv!.getX(i)).toBeCloseTo(position!.getX(i));
      expect(uv!.getY(i)).toBeCloseTo(position!.getY(i));
      checked++;
    }
    expect(checked).toBe(16);
  });
});

describe('pipes and rods', () => {
  const pipe = { id: 'p', from: 1, to: 5, at: 2, up: 3, radius: 0.1, colour: '#fff' };

  it('runs a pipe along either axis', () => {
    expect(bounds(pipeGeometry({ ...pipe, along: 'x' }))).toEqual({ min: [1, 2.9, 1.9], max: [5, 3.1, 2.1] });
    expect(bounds(pipeGeometry({ ...pipe, along: 'y' }))).toEqual({ min: [1.9, 2.9, 1], max: [2.1, 3.1, 5] });
  });

  it('reaches from one point to the other', () => {
    const { min, max } = bounds(rodGeometry({ x: 0, y: 0, up: 0 }, { x: 0, y: 0, up: 2 }, 0.05));
    expect([min[1], max[1]]).toEqual([0, 2]);
  });
});

describe('glow', () => {
  it('shares the same light over a larger surface', () => {
    expect(glow(2000, 0.4) * 0.4).toBeCloseTo(glow(2000, 0.1) * 0.1);
  });
});
