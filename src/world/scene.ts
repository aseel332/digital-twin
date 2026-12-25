import {
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Scene,
} from 'three';

/**
 * Store size in metres. The floor plan's x is Three.js x, and its y is
 * Three.js z, so positions match docs/3d-build-plan.md. Height is Three.js y.
 */
export const STORE = { width: 26, depth: 15 } as const;

const FLOOR_THICKNESS = 0.1;
/** Lifts the grid just off the floor so the two surfaces don't flicker. */
const GRID_LIFT = 0.002;

export function createScene(): Scene {
  const scene = new Scene();
  scene.background = new Color('#cfd6dc');
  scene.add(createFloor(), createGrid());

  const sun = new DirectionalLight('#ffffff', 1.5);
  sun.position.set(STORE.width / 2 - 6, 12, STORE.depth / 2 + 4);
  sun.target.position.set(STORE.width / 2, 0, STORE.depth / 2);
  scene.add(new HemisphereLight('#ffffff', '#8a8578', 1.6), sun, sun.target);

  return scene;
}

function createFloor(): Mesh {
  const floor = new Mesh(
    new BoxGeometry(STORE.width, FLOOR_THICKNESS, STORE.depth),
    new MeshStandardMaterial({ color: '#a7a69f', roughness: 0.9 }),
  );
  floor.name = 'floor';
  floor.position.set(STORE.width / 2, -FLOOR_THICKNESS / 2, STORE.depth / 2);
  return floor;
}

/** One-metre squares for judging scale while walking. */
function createGrid(): LineSegments {
  const points: number[] = [];
  for (let x = 0; x <= STORE.width; x++) points.push(x, 0, 0, x, 0, STORE.depth);
  for (let z = 0; z <= STORE.depth; z++) points.push(0, 0, z, STORE.width, 0, z);

  const grid = new LineSegments(
    new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3)),
    new LineBasicMaterial({ color: '#7d7c76' }),
  );
  grid.name = 'grid';
  grid.position.y = GRID_LIFT;
  return grid;
}
