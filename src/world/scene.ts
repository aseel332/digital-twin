import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Scene,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import type { Block } from '../layout/blocks.ts';
import { tubeLights } from '../layout/building.ts';
import { centreOf } from '../layout/geometry.ts';
import { lightVolumes } from '../layout/light-volumes.ts';
import type { OpenScene } from '../layout/open-scene.ts';
import type { Layout, Rect } from '../layout/types.ts';
import { createBuilding } from './building.ts';
import { addEvenLight, bakeLight, skyColour } from './lighting.ts';
import { loadMaterials } from './materials.ts';
import type { Quality } from './quality.ts';

// The floor plan's x, y and up are Three.js x, z and y.

/** Builds the scene and works out its lighting. */
export async function createScene(
  renderer: WebGPURenderer,
  layout: Layout,
  open: OpenScene,
  quality: Quality,
): Promise<Scene> {
  const scene = new Scene();
  const objects = open.objects.length > 0 ? [createBlocks(open.objects), createEdges(open.objects)] : [];
  for (const object of objects) scene.add(object);

  if (!open.building) {
    scene.background = new Color('#cfd6dc');
    scene.add(createFloor(open.floor), createGrid(open.floor));
    addEvenLight(scene, open.area);
    return scene;
  }

  scene.background = skyColour();
  const { surfaces, details } = createBuilding(layout, await loadMaterials(quality));
  scene.add(surfaces, details);
  if (!quality.light) {
    addEvenLight(scene, open.area);
    return scene;
  }
  // The blocks are solid, unlike the open racks that will replace them, so for
  // now they receive light but don't block it. Small details are left out because
  // they make this step several times slower and hardly change the result.
  const volumes = lightVolumes(layout, quality.light.spacing);
  bakeLight(renderer, scene, tubeLights(layout), volumes, [details, ...objects], quality.light);
  return scene;
}

function createFloor(rect: Rect): Mesh {
  const thickness = 0.01;
  const floor = new Mesh(
    new BoxGeometry(rect.width, thickness, rect.depth),
    new MeshStandardMaterial({ color: '#b9b8b2', roughness: 0.9 }),
  );
  const { x, y } = centreOf(rect);
  floor.name = 'floor';
  floor.position.set(x, -thickness / 2, y);
  return floor;
}

/** One-metre squares for judging scale while walking. */
function createGrid(rect: Rect): LineSegments {
  const [right, bottom] = [rect.x + rect.width, rect.y + rect.depth];
  const points: number[] = [];
  for (let x = Math.ceil(rect.x); x <= right; x++) points.push(x, 0, rect.y, x, 0, bottom);
  for (let y = Math.ceil(rect.y); y <= bottom; y++) points.push(rect.x, 0, y, right, 0, y);
  const grid = createLines('grid', points, '#98978f');
  // Just above the floor, so the two don't flicker.
  grid.position.y = 0.004;
  return grid;
}

/** Draws every block as one instanced mesh, which is far quicker than separate ones. */
function createBlocks(blocks: Block[]): InstancedMesh {
  const mesh = new InstancedMesh(
    new BoxGeometry(1, 1, 1),
    // Pushed back a touch, so the outlines drawn on top stay unbroken.
    new MeshStandardMaterial({ roughness: 0.8, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
    blocks.length,
  );
  mesh.name = 'blocks';
  const matrix = new Matrix4();
  const upright = new Quaternion();
  blocks.forEach((block, index) => {
    const { x, y } = centreOf(block);
    matrix.compose(
      new Vector3(x, block.up + block.height / 2, y),
      upright,
      new Vector3(block.width, block.height, block.depth),
    );
    mesh.setMatrixAt(index, matrix);
    mesh.setColorAt(index, new Color(block.colour));
  });
  mesh.computeBoundingSphere();
  return mesh;
}

/** Outlines, so neighbouring blocks of one colour can be told apart. */
function createEdges(blocks: Block[]): LineSegments {
  const points = blocks.flatMap((block) => {
    const xs = [block.x, block.x + block.width];
    const ys = [block.y, block.y + block.depth];
    const ups = [block.up, block.up + block.height];
    return [
      ...ys.flatMap((y) => ups.flatMap((up) => [xs[0]!, up, y, xs[1]!, up, y])),
      ...xs.flatMap((x) => ups.flatMap((up) => [x, up, ys[0]!, x, up, ys[1]!])),
      ...xs.flatMap((x) => ys.flatMap((y) => [x, ups[0]!, y, x, ups[1]!, y])),
    ];
  });
  return createLines('edges', points, '#3b3f46');
}

function createLines(name: string, points: number[], colour: string): LineSegments {
  const lines = new LineSegments(
    new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3)),
    new LineBasicMaterial({ color: colour }),
  );
  lines.name = name;
  return lines;
}
