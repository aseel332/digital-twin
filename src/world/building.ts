import { Group, Mesh, MeshStandardMaterial } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildingParts, TUBE_SIZE, tubeBox, tubeLights, type Finish, type Tube } from '../layout/building.ts';
import type { Box, CctvCamera, Layout, Position } from '../layout/types.ts';
import { tubeMaterial } from './lighting.ts';
import type { Materials } from './materials.ts';
import { boxesGeometry, pipeGeometry, rodGeometry } from './shapes.ts';

export interface Building {
  /** The large surfaces that decide how light spreads. */
  surfaces: Group;
  /** Everything else: doors, trim, pipes, lights and cameras. */
  details: Group;
}

const SURFACES: ReadonlySet<Finish> = new Set<Finish>(['floor', 'ground', 'plaster', 'panel']);

export function createBuilding(layout: Layout, materials: Materials): Building {
  const surfaces = named('surfaces', new Group());
  const details = named('details', new Group());
  for (const [finish, parts] of Map.groupBy(buildingParts(layout), (part) => part.finish)) {
    const mesh = named(finish, new Mesh(boxesGeometry(parts), materials[finish]));
    (SURFACES.has(finish) ? surfaces : details).add(mesh);
  }

  const lights = tubeLights(layout);
  details.add(
    named('lamps', new Mesh(boxesGeometry(lights.flatMap(lampBoxes)), materials.lamp)),
    named('tubes', new Mesh(boxesGeometry(lights.map(glowBox)), tubeMaterial())),
    createCctv(layout, materials),
  );
  for (const [colour, pipes] of Map.groupBy(layout.fittings.pipes, (pipe) => pipe.colour)) {
    const paint = new MeshStandardMaterial({ color: colour, roughness: 0.45 });
    details.add(named('pipes', new Mesh(mergeGeometries(pipes.map(pipeGeometry)), paint)));
  }
  return { surfaces, details };
}

/** The lower part of a tube light is the lamp, and the upper part its housing. */
function glowBox(tube: Tube): Box {
  const box = tubeBox(tube, TUBE_SIZE.width * 0.7);
  return { ...box, height: box.height / 2 };
}

function lampBoxes(tube: Tube): Box[] {
  const box = tubeBox(tube);
  const top = box.up + box.height;
  const housing = { ...box, up: box.up + box.height / 2, height: box.height / 2 };
  const drop = tube.ceiling - top;
  if (drop < 0.05) return [housing];

  const thickness = 0.012;
  const rods = [-0.4, 0.4].map((offset): Box => ({
    x: tube.x + (tube.along === 'x' ? offset : 0) - thickness / 2,
    y: tube.y + (tube.along === 'y' ? offset : 0) - thickness / 2,
    up: top,
    width: thickness,
    depth: thickness,
    height: drop,
  }));
  return [housing, ...rods];
}

/** Bullet cameras: a white body with a sun hood and a black lens, on a short arm. */
function createCctv(layout: Layout, materials: Materials): Group {
  const { cctv } = layout.fittings;
  const group = named('cctv', new Group());
  const towards = ({ lookAt, ...at }: CctvCamera, distance: number): Position => {
    const [dx, dy, dUp] = [lookAt.x - at.x, lookAt.y - at.y, lookAt.up - at.up];
    const scale = distance / Math.hypot(dx, dy, dUp);
    return { x: at.x + dx * scale, y: at.y + dy * scale, up: at.up + dUp * scale };
  };
  const rods = (from: number, to: number, radius: number) =>
    mergeGeometries(cctv.map((camera) => rodGeometry(towards(camera, from), towards(camera, to), radius)));
  const arms = mergeGeometries(
    cctv.map((camera) => rodGeometry(camera, { ...camera, up: layout.size.height }, 0.012)),
  );
  group.add(
    new Mesh(rods(-0.08, 0.1, 0.035), materials.lamp),
    new Mesh(rods(0.09, 0.103, 0.028), materials.dark),
    new Mesh(arms, materials.lamp),
  );
  return group;
}

function named<T extends { name: string }>(name: string, object: T): T {
  object.name = name;
  return object;
}
