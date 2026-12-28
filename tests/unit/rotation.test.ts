import { Quaternion, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { combined, crooked, turnedBy, turnOf, turnPoint, UPRIGHT } from '../../src/layout/rotation.ts';
import type { Rotation } from '../../src/layout/types.ts';

const UPWARDS = new Vector3(0, 1, 0);
/** The floor plan's x, y and up are Three.js x, z and y. */
const quaternion = ({ x, y, up, w }: Rotation): Quaternion => new Quaternion(x, up, y, w);

describe('turnedBy', () => {
  it('turns something further around, whichever way it lies', () => {
    const lying = new Quaternion(0.3, -0.5, 0.1, 0.8).normalize();
    for (const turn of [0, 0.4, Math.PI / 2, Math.PI, -2]) {
      const turned = quaternion(turnedBy({ x: lying.x, y: lying.z, up: lying.y, w: lying.w }, turn));
      const wanted = new Quaternion().setFromAxisAngle(UPWARDS, turn).multiply(lying);
      expect(turned.angleTo(wanted), `${turn}`).toBeCloseTo(0, 5);
    }
  });
});

describe('crooked', () => {
  it('lowers one side, and still faces the right way', () => {
    for (const turn of [0, Math.PI / 2, Math.PI]) {
      const hung = quaternion(crooked(0.05, turn));
      const front = new Vector3(0, 0, 1).applyQuaternion(hung);
      expect(front.distanceTo(new Vector3(Math.sin(turn), 0, Math.cos(turn)))).toBeCloseTo(0);
      expect(Math.abs(new Vector3(1, 0, 0).applyQuaternion(hung).y)).toBeCloseTo(Math.sin(0.05));
    }
  });
});

describe('turnPoint and combined', () => {
  const rotations = [UPRIGHT, crooked(0.4, 1.2), crooked(-1.3, 2.9), turnedBy({ x: Math.SQRT1_2, y: 0, up: 0, w: Math.SQRT1_2 }, 0.7)];

  it('do the same as Three.js, with the axes of the floor plan', () => {
    for (const outer of rotations) {
      const point = turnPoint(outer, { x: 0.3, y: -0.7, up: 1.1 });
      const expected = new Vector3(0.3, 1.1, -0.7).applyQuaternion(quaternion(outer));
      expect([point.x, point.up, point.y]).toEqual([...expected].map((value) => expect.closeTo(value, 10)));
      for (const inner of rotations) {
        const both = quaternion(outer).multiply(quaternion(inner));
        const { x, y, up, w } = combined(outer, inner);
        expect([x, up, y, w]).toEqual([...both].map((value) => expect.closeTo(value, 10)));
      }
    }
  });

  it('turnOf gives back how far something was turned', () => {
    for (const turn of [-2.5, -0.3, 0, 1, 3]) expect(turnOf(turnedBy(UPRIGHT, turn))).toBeCloseTo(turn, 10);
    // A little crooked makes little difference.
    expect(turnOf(crooked(0.05, 1))).toBeCloseTo(1, 2);
  });
});
