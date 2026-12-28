import {
  BoxGeometry,
  BufferGeometry,
  type Camera,
  Color,
  Float32BufferAttribute,
  Frustum,
  Group,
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
import { buildingParts, coldRooms, frostyRooms, tubeLights, type Finish } from '../layout/building.ts';
import { allLocations } from '../layout/equipment.ts';
import { boxContains, centreOf } from '../layout/geometry.ts';
import { lightVolumes } from '../layout/light-volumes.ts';
import type { OpenScene } from '../layout/open-scene.ts';
import { pigeonholeLocations } from '../layout/pigeonholes.ts';
import { mainAisles, rackSurfaces, tieBeams, type RackBay, type ShelfLocation } from '../layout/racks.ts';
import type { Task } from '../layout/tasks.ts';
import type { Layout, Position, Rect } from '../layout/types.ts';
import { isUnit, type Unit } from '../products/stock.ts';
import { createBuilding } from './building.ts';
import type { Copies } from './copies.ts';
import { createDust } from './dust.ts';
import { createEquipment } from './equipment.ts';
import { createFittings } from './fittings.ts';
import { mistIn } from './frost.ts';
import { addEvenLight, DAYLIGHT, measureLight, skyColour, type LitSurface } from './lighting.ts';
import { loadMaterials, reflectance } from './materials.ts';
import { createOutline, mark, outlineOf } from './outline.ts';
import { createPigeonholes } from './pigeonholes.ts';
import { createProducts } from './products.ts';
import type { Quality } from './quality.ts';
import { createLabels, createRacks } from './racks.ts';
import { createReflections, middleOfAisle, middleOfRoom, photograph } from './reflections.ts';
import { Spots } from './spots.ts';
import { createStreet } from './street.ts';
import { createTruck } from './truck.ts';

// The floor plan's x, y and up are Three.js x, z and y.

export interface Stage {
  scene: Scene;
  /** Prepares everything that can be seen from the camera, and nothing else. */
  lookFrom(camera: Camera): void;
}

/** Builds the scene and works out its lighting. */
export async function createStage(
  renderer: WebGPURenderer,
  layout: Layout,
  open: OpenScene,
  units: Unit[],
  quality: Quality,
): Promise<Stage> {
  const scene = new Scene();
  const spots = new Spots(open, layout);
  const copies = await Promise.all([
    createProducts(units, spots.numberOf, quality),
    createEquipment(open.equipment, layout.types, spots.numberOf, quality),
  ]);
  const show = (distances: Float32Array): void => copies.flat().forEach((each) => each.show(distances));
  const stage: Stage = { scene, lookFrom: (camera) => show(spots.distancesFrom(...sightOf(camera))) };

  if (open.objects.length > 0) scene.add(createBlocks(open.objects), createEdges(open.objects));
  for (const truck of open.trucks) scene.add(await createTruck(truck, quality.smallParts));
  const mirrors = open.building && open.racks.length > 0 && quality.light !== undefined;
  // A bay on its own has no neighbours to be tied to.
  const ties = open.building && open.racks.length > 0 ? tieBeams(layout) : [];
  // Ice only grows in the cold room itself, and its crystals are too small for slow computers.
  const freezers = open.building && quality.surfaceDetail ? frostyRooms(layout) : [];
  const isFrosty = ({ box }: RackBay): boolean => freezers.some((room) => boxContains(room, box));
  scene.add(createRacks(open.racks, ties, quality, mirrors, isFrosty), ...copies.flat());

  if (open.pigeonholes.length > 0) scene.add(createPigeonholes(open.pigeonholes));

  const locations = [...allLocations(open, layout.racks), ...pigeonholeLocations(open.pigeonholes)];
  if (locations.length > 0) scene.add(createLabels(locations, quality));
  if (open.task) scene.add(createTarget(open.task, locations, copies.flat()));

  if (!open.building) {
    scene.background = new Color('#cfd6dc');
    scene.add(createFloor(open.floor), createGrid(open.floor));
    // The sun has to shine in through the open doors of a truck.
    addEvenLight(scene, open.area, open.trucks.length > 0 ? 'high' : 'low');
    return stage;
  }

  scene.background = skyColour();
  scene.add(createBuilding(layout, await loadMaterials(quality)), createFittings(layout, quality, mirrors), await createStreet(layout, quality.light ? DAYLIGHT : 1));
  // There is one freezer, and a scene can only have one kind of fog.
  if (freezers[0]) scene.fogNode = mistIn(freezers[0]);
  if (quality.surfaceDetail && open.racks.length > 0) scene.add(createDust(open.racks));
  if (quality.light) {
    const volumes = lightVolumes(layout, quality.light.spacing, open.racks.length > 0);
    const surfaces = litSurfaces(layout, open);
    const grids = measureLight(renderer, surfaces, tubeLights(layout), volumes, quality.light);
    scene.add(...grids);
    if (mirrors) {
      const inAisles = grids[volumes.findIndex(({ id }) => id === 'racks')];
      const aisles = mainAisles(layout);
      const picture = (from: Position) => {
        show(spots.distancesFrom(from));
        return photograph(renderer, scene, from);
      };
      const rooms = coldRooms(layout);
      const pictured = rooms[Math.floor(rooms.length / 2)];
      const pictures = [picture(middleOfAisle(aisles)), ...(pictured ? [picture(middleOfRoom(pictured))] : [])] as const;
      scene.add(createReflections(pictures[0], aisles, inAisles!, pictured && { ...pictures[1]!, pictured, rooms }));
    }
  } else {
    addEvenLight(scene, open.area);
  }
  return stage;
}

/** Where the camera is, and the space that fits in its picture. */
function sightOf(camera: Camera): [eye: Position, view: Frustum] {
  camera.updateMatrixWorld();
  const { x, y, z } = new Vector3().setFromMatrixPosition(camera.matrixWorld);
  const matrix = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  return [{ x, y: z, up: y }, new Frustum().setFromProjectionMatrix(matrix, camera.coordinateSystem)];
}

/** The large surfaces that decide how light spreads. The rest is too small to matter. */
function litSurfaces(layout: Layout, open: OpenScene): LitSurface[] {
  const large: ReadonlySet<Finish> = new Set<Finish>(['floor', 'ground', 'plaster', 'panel', 'outer-paint']);
  return [
    ...buildingParts(layout).filter((part) => large.has(part.finish)),
    ...rackSurfaces(open.racks),
  ].map((part) => ({ ...part, reflects: reflectance(part.finish) }));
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

/** Marks what a task is about: a place on a shelf, a pigeonhole, a parcel, or some of the things in a crate. */
function createTarget({ target, product }: Task, locations: ShelfLocation[], copies: Copies[]): Group {
  const marks = new Group();
  marks.name = 'target';
  const location = locations.find(({ code }) => code === target);
  if (location) {
    const { x, y, up, width, depth, height } = location.space;
    const outline = mark(createOutline(new Vector3(width, height, depth)));
    outline.position.set(x + width / 2, up + height / 2, y + depth / 2);
    marks.add(outline);
  }
  for (const each of copies) {
    for (const item of each.items) {
      const wanted = product ? isUnit(item) && item.location === target && item.product.id === product : item.id === target;
      if (wanted) marks.add(mark(outlineOf(item, each.shapeOf(item))));
    }
  }
  if (marks.children.length === 0) throw new Error(`There is no "${product ?? target}" to mark`);
  return marks;
}

function createLines(name: string, points: number[], colour: string): LineSegments {
  const lines = new LineSegments(
    new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3)),
    new LineBasicMaterial({ color: colour }),
  );
  lines.name = name;
  return lines;
}
