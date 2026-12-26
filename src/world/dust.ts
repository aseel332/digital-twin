import { Mesh, MeshStandardNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { smoothstep, texture, uv } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { RackBay } from '../layout/racks.ts';
import { smudgePattern } from './patterns.ts';

const COLOUR = '#5d5546';
/** Sweeping misses this much of the floor along the racks, in metres. */
const REACH = { under: 0.1, out: 0.2 } as const;
/** Just above the floor, so the two don't flicker. */
const LIFT = 0.002;
/** How much of the floor the thickest dust hides. */
const THICKEST = 0.8;

/** Dust on the floor along the front of the racks, where brooms and trolleys don't reach. */
export function createDust(bays: RackBay[]): Mesh {
  const depth = REACH.under + REACH.out;
  const strips = bays.map(({ box, facing }) => {
    const out = facing === 'high' ? 1 : -1;
    const front = facing === 'high' ? box.y + box.depth : box.y;
    const strip = new PlaneGeometry(box.width, depth).rotateX(-Math.PI / 2);
    strip.translate(box.x + box.width / 2, box.up + LIFT, front + (out * (REACH.out - REACH.under)) / 2);
    // Across: metres along the row, so neighbours match. Down: from 0 under the rack to 1 in the aisle.
    const { position, uv: places } = strip.attributes;
    for (let i = 0; i < position!.count; i++) {
      places!.setXY(i, position!.getX(i), ((position!.getZ(i) - front) * out + REACH.under) / depth);
    }
    return strip;
  });

  const material = new MeshStandardNodeMaterial({ color: COLOUR, roughness: 1, transparent: true, depthWrite: false });
  const clouds = texture(smudgePattern(), uv().mul(0.7)).r;
  // Thick patches reach further into the aisle than thin ones.
  const thick = smoothstep(0.18, 0.41, clouds);
  const fade = smoothstep(0.15, thick.mul(0.5).add(0.5), uv().y).oneMinus();
  material.opacityNode = fade.mul(thick.mul(0.6).add(0.4)).mul(THICKEST);
  const dust = new Mesh(mergeGeometries(strips), material);
  dust.name = 'dust';
  return dust;
}
