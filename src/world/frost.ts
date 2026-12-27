import type { MeshStandardNodeMaterial, Node } from 'three/webgpu';
import { cameraPosition, color, exp, float, fog, materialColor, max, min, mix, mx_noise_float, normalWorld, positionWorld, smoothstep, vec3 } from 'three/tsl';
import type { Box } from '../layout/types.ts';

const ICE = '#eef4f8';
/** How misty the air is: the share of light lost in each metre. */
const MIST = { density: 0.055, colour: '#c3ced6' } as const;

/** How much ice there is on something, as shares of its surface from 0 to 1. */
export interface Ice {
  /** Thick white ice, in patches. */
  crust: number;
  /** A thin layer all over, which the surface still shows through. */
  haze: number;
}

/** Covers a material with ice. */
export function frosted<T extends MeshStandardNodeMaterial>(material: T, { crust, haze }: Ice): T {
  const patches = mx_noise_float(positionWorld.mul(7)).mul(0.6).add(mx_noise_float(positionWorld.mul(27)).mul(0.4));
  const crystals = mx_noise_float(positionWorld.mul(130)).mul(0.3);
  // Ice settles on top of things more than below them.
  const height = patches.add(crystals).add(normalWorld.y.mul(0.1)).toVar();
  const edge = 0.6 - crust * 1.2;
  const thick = smoothstep(edge - 0.1, edge + 0.4, height).mul(0.9);
  // The thin layer has been wiped off here and there by hands and boxes.
  const thin = smoothstep(-0.7, 0.5, height).mul(haze);
  const ice = max(thick, thin).toVar();
  material.colorNode = mix(materialColor.rgb, color(ICE), ice);
  material.metalnessNode = float(material.metalness).mul(ice.oneMinus());
  return material;
}

/** Fog that stays inside one room, from what the view ray crosses of it. */
export function mistIn({ x, y, up, width, depth, height }: Box): Node {
  const [low, high] = [vec3(x, up, y), vec3(x + width, up + height, y + depth)];
  const ray = positionWorld.sub(cameraPosition);
  // Where the ray enters and leaves the room, from 0 at the camera to 1 at what is seen.
  const [a, b] = [low.sub(cameraPosition).div(ray), high.sub(cameraPosition).div(ray)];
  const [near, far] = [min(a, b), max(a, b)];
  const enters = max(max(near.x, near.y), max(near.z, 0));
  const leaves = min(min(far.x, far.y), min(far.z, 1));
  const crossed = leaves.sub(enters).max(0).mul(ray.length());
  return fog(color(MIST.colour), exp(crossed.mul(-MIST.density)).oneMinus());
}
