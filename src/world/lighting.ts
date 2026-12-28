import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Scene,
  type WebGPURenderer,
} from 'three/webgpu';
import { LightProbeGrid } from 'three/addons/lighting/LightProbeGrid.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TUBE_SIZE, type Tube } from '../layout/building.ts';
import { centreOf } from '../layout/geometry.ts';
import type { LightVolume } from '../layout/light-volumes.ts';
import type { Box, Rect, Side } from '../layout/types.ts';
import type { LightQuality } from './quality.ts';
import { boxesGeometry } from './shapes.ts';

/** Light given out by one 20 W LED tube, in lumens. */
const TUBE_LUMENS = 2000;
/** The brightness drawn as full white, in candela per square metre: the camera's exposure. */
const WHITE_LEVEL = 50;
/** A shaded lane in daylight. Open sky would be far brighter. */
const OUTDOORS = 130;

const SKY_COLOUR = '#dbe6f0';
const TUBE_COLOUR = '#f3f7ff';
/**
 * Tubes are too thin to show up in the small pictures used to measure light, so
 * bigger lamps giving out the same light stand in for them. The smaller the
 * pictures, the wider the lamps, or they would fall between two pixels.
 */
const STAND_IN = { pixels: 5, height: 0.12 } as const;
/**
 * Lamps right under a ceiling. The light at a point is stored roughly, and next
 * to a narrow lamp that would make the ceiling around it black, so these are wide.
 */
const UNDER_CEILING = { width: 0.8, into: 0.02 } as const;
/** How LED tubes spread their light: almost all of it goes down, because the housing blocks the rest. */
const SHARES = { bottom: 0.72, sides: 0.23, top: 0.05 } as const;

/** How bright something white is outside, where 1 is drawn as full white. */
export const DAYLIGHT = OUTDOORS / WHITE_LEVEL;

export const skyColour = (): Color => new Color(SKY_COLOUR).multiplyScalar(DAYLIGHT);

/** The brightness of a flat surface that gives out `lumens` evenly to one side. */
export function glow(lumens: number, area: number): number {
  return lumens / (Math.PI * area) / WHITE_LEVEL;
}

export function tubeMaterial(): MeshBasicMaterial {
  const colour = new Color(TUBE_COLOUR);
  return new MeshBasicMaterial({ color: colour.multiplyScalar(glow(TUBE_LUMENS, TUBE_SIZE.length * TUBE_SIZE.width)) });
}

/** A box that light bounces off. */
export interface LitSurface extends Box {
  reflects: Color;
}

/**
 * Measures the light from the tubes, bounced around the store. Everything in a
 * scene with these grids is lit by them, including objects that move.
 *
 * Every point of every grid needs six small pictures of the store, so they are
 * taken in a copy of it that has only the large surfaces, drawn as one mesh.
 */
export function measureLight(
  renderer: WebGPURenderer,
  surfaces: LitSurface[],
  tubes: Tube[],
  volumes: LightVolume[],
  { pictureSize, bounces }: LightQuality,
): LightProbeGrid[] {
  const scene = new Scene();
  scene.background = skyColour();
  const grids = volumes.map(({ x, y, up, width, depth, height, points, priority }) => {
    const grid = new LightProbeGrid(width, height, depth, points.x, points.up, points.y);
    grid.position.set(x + width / 2, up + height / 2, y + depth / 2);
    grid.priority = priority;
    grid.updateBoundingBox();
    scene.add(grid);
    return grid;
  });

  const meshes = [createSurfaces(surfaces), createStandIns(tubes, STAND_IN.pixels / pictureSize)];
  scene.add(...meshes);

  // One round per bounce over the whole building, so light can cross from room to room.
  for (let pass = 0; pass <= bounces; pass++) {
    for (const grid of grids) {
      grid.bake(renderer, scene, { cubemapSize: pictureSize, near: 0.02, far: 60, pass });
    }
  }

  for (const { geometry, material } of meshes) {
    geometry.dispose();
    material.dispose();
  }
  return grids;
}

function createSurfaces(surfaces: LitSurface[]): Mesh<BufferGeometry, MeshStandardMaterial> {
  const geometry = boxesGeometry(surfaces);
  const cornersPerBox = geometry.attributes.position!.count / surfaces.length;
  const colours = surfaces.flatMap(({ reflects }) =>
    Array.from({ length: cornersPerBox }, () => reflects.toArray()).flat(),
  );
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
  return new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
}

/** Boxes that shine mostly from the bottom. */
function createStandIns(tubes: Tube[], width: number): Mesh<BufferGeometry, MeshBasicMaterial> {
  const { height } = STAND_IN;
  const { length } = TUBE_SIZE;
  const brightnessOf = (width: number) => ({
    bottom: glow(TUBE_LUMENS * SHARES.bottom, width * length),
    sides: glow(TUBE_LUMENS * SHARES.sides, 2 * height * (width + length)),
    top: glow(TUBE_LUMENS * SHARES.top, width * length),
  });

  const lamps = tubes.map(({ along, x, y, up, ceiling }) => {
    const hangs = ceiling - up > TUBE_SIZE.height;
    const across = hangs ? width : Math.max(width, UNDER_CEILING.width);
    const brightness = brightnessOf(across);
    const lamp = new BoxGeometry(along === 'x' ? length : across, height, along === 'x' ? across : length);
    const { normal } = lamp.attributes;
    const shades = Array.from({ length: normal!.count }, (_, i) => {
      const up = normal!.getY(i);
      return up > 0.5 ? brightness.top : up < -0.5 ? brightness.bottom : brightness.sides;
    });
    lamp.setAttribute('color', new Float32BufferAttribute(shades.flatMap((shade) => [shade, shade, shade]), 3));
    // Its top is level with the tube. Where that is right under a ceiling, the lamp reaches into it,
    // because points on the ceiling can see through a lamp that they are inside of, but not past one.
    const top = hangs ? up : ceiling + UNDER_CEILING.into;
    return lamp.translate(x, top - height / 2, y);
  });
  return new Mesh(mergeGeometries(lamps), new MeshBasicMaterial({ color: TUBE_COLOUR, vertexColors: true }));
}

/** The same light everywhere, for single objects and slow computers. `from` is the side of x that the sun is on. */
export function addEvenLight(scene: Scene, area: Rect, from: Side = 'low'): void {
  const { x, y } = centreOf(area);
  const sun = new DirectionalLight('#ffffff', 1.5);
  if (from === 'low') sun.position.set(x - 6, 12, y + 4);
  else sun.position.set(x + 9, 6, y + 4);
  sun.target.position.set(x, 0, y);
  scene.add(new HemisphereLight('#ffffff', '#8a8578', 1.8), sun, sun.target);
}
