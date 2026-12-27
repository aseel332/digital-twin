import { Quaternion, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { crooked, turnedBy } from '../../src/layout/rotation.ts';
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
