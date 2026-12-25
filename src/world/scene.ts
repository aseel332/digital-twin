import {
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Scene,
  Vector3,
} from 'three';
import type { Block } from '../layout/blocks.ts';
import { centreOf } from '../layout/geometry.ts';
import type { OpenScene } from '../layout/open-scene.ts';
import type { Rect } from '../layout/types.ts';

// The floor plan's x, y and up are Three.js x, z and y.

const GROUND_COLOUR = '#83868b';
const FLOOR_COLOUR = '#b9b8b2';
/** Small height gaps between flat surfaces, so they don't flicker. */
const LAYERS = { ground: -0.02, floor: 0, zone: 0.004, grid: 0.008 } as const;

export function createScene(open: OpenScene): Scene {
  const scene = new Scene();
  scene.background = new Color('#cfd6dc');

  scene.add(createSurface('ground', open.area, GROUND_COLOUR, LAYERS.ground));
  scene.add(createSurface('floor', open.floor, FLOOR_COLOUR, LAYERS.floor));
  for (const zone of open.zones) {
    scene.add(createSurface(zone.id, zone.box, zone.colour ?? FLOOR_COLOUR, LAYERS.zone));
  }
  scene.add(createGrid(open.floor), createBlocks(open.blocks), createEdges(open.blocks));
  addLights(scene, open.area);
  return scene;
}

function createSurface(name: string, rect: Rect, colour: string, top: number): Mesh {
  const thickness = 0.002;
  const surface = new Mesh(
    new BoxGeometry(rect.width, thickness, rect.depth),
    new MeshStandardMaterial({ color: colour, roughness: 0.9 }),
  );
  const { x, y } = centreOf(rect);
  surface.name = name;
  surface.position.set(x, top - thickness / 2, y);
  return surface;
}

/** One-metre squares for judging scale while walking. */
function createGrid(rect: Rect): LineSegments {
  const [right, bottom] = [rect.x + rect.width, rect.y + rect.depth];
  const points: number[] = [];
  for (let x = Math.ceil(rect.x); x <= right; x++) points.push(x, 0, rect.y, x, 0, bottom);
  for (let y = Math.ceil(rect.y); y <= bottom; y++) points.push(rect.x, 0, y, right, 0, y);
  const grid = createLines('grid', points, '#98978f');
  grid.position.y = LAYERS.grid;
  return grid;
}

/** Draws every block as one instanced mesh, which is far quicker than separate ones. */
function createBlocks(blocks: Block[]): InstancedMesh {
  const mesh = new InstancedMesh(
    new BoxGeometry(1, 1, 1),
    new MeshStandardMaterial({ roughness: 0.8 }),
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

function addLights(scene: Scene, area: Rect): void {
  const { x, y } = centreOf(area);
  const sun = new DirectionalLight('#ffffff', 1.5);
  sun.position.set(x - 6, 12, y + 4);
  sun.target.position.set(x, 0, y);
  scene.add(new HemisphereLight('#ffffff', '#8a8578', 1.8), sun, sun.target);
}
