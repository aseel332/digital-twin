import {
  type BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cabOf, type Truck } from '../layout/truck.ts';
import type { Box, Position } from '../layout/types.ts';
import { fill, loadFonts, write } from '../products/pen.ts';
import { boxesGeometry, rodGeometry } from './shapes.ts';

/** What the parts of a truck are made of. */
const FINISHES = {
  body: { color: '#e9eae6', roughness: 0.5 },
  lining: { color: '#c9ccca', roughness: 0.62 },
  boards: { color: '#6d5f4e', roughness: 0.85 },
  cab: { color: '#2d62a3', roughness: 0.32 },
  dark: { color: '#24262a', roughness: 0.75 },
  steel: { color: '#a3a8ab', roughness: 0.45 },
  glass: { color: '#1b242b', roughness: 0.08 },
  red: { color: '#b3201c', roughness: 0.3 },
  amber: { color: '#e08a1c', roughness: 0.3 },
} as const;

export type TruckFinish = keyof typeof FINISHES;

const WHEEL = { radius: 0.375, rim: 0.2, width: 0.2 } as const;
/** From the back of the truck to its rear wheels, and from the back of the cab to the front ones. */
const AXLES = { rear: 1.05, front: 0.86 } as const;
/** Folds in the steel sides, which make them stiff. */
const FOLD = { every: 0.18, width: 0.09, deep: 0.018 } as const;
const DOOR = { thick: 0.035, gap: 0.012 } as const;
/** The painted beam below the doors, with the lights. */
const BEAM = { height: 0.15, thick: 0.05 } as const;
const PLATE = { width: 0.5, height: 0.12 } as const;

/** Draws a truck with its doors open. The load is drawn with everything else that can be moved. */
export async function createTruck(truck: Truck, detailed: boolean): Promise<Group> {
  const group = new Group();
  group.name = truck.id;
  for (const [finish, geometry] of truckParts(truck, detailed)) {
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ ...FINISHES[finish], ...(finish === 'cab' && { side: DoubleSide }) }));
    mesh.name = `${truck.id}-${finish}`;
    group.add(mesh);
  }
  group.add(await createSign(truck));
  return group;
}

/** One model for each finish, in the place where the truck stands. */
export function truckParts(truck: Truck, detailed: boolean): Map<TruckFinish, BufferGeometry> {
  const { box, inside } = truck;
  const parts = new Map<TruckFinish, BufferGeometry[]>();
  const add = (finish: TruckFinish, ...models: BufferGeometry[]): void => {
    parts.set(finish, [...(parts.get(finish) ?? []), ...models.map((model) => (model.index ? model.toNonIndexed() : model))]);
  };
  const [back, right] = [box.x + box.width, box.y + box.depth];
  const [roof, floor] = [box.up + box.height, inside.up];
  const walls = { up: floor, height: roof - floor };

  // The part that carries the load: a steel shell with a flat lining.
  const lining = 0.012;
  const [thickLeft, thickRight] = [inside.y - box.y - lining, right - inside.y - inside.depth - lining];
  const fold = detailed ? FOLD.deep : 0;
  add('body', boxesGeometry([
    { x: box.x, y: box.y + fold, width: box.width, depth: thickLeft - fold, ...walls },
    { x: box.x, y: right - thickRight, width: box.width, depth: thickRight - fold, ...walls },
    { x: box.x, y: box.y + thickLeft, width: inside.x - box.x - lining, depth: box.depth - thickLeft - thickRight, ...walls },
    { x: box.x, y: box.y + thickLeft, width: box.width, depth: box.depth - thickLeft - thickRight, up: roof - 0.02, height: 0.02 },
    ...(detailed ? folds(box, walls) : []),
    // A frame around the door, and rails along the bottom and the top.
    ...[box.y, right - 0.045].map((y) => ({ x: back - 0.05, y, width: 0.05, depth: 0.045, ...walls })),
    ...[box.y - 0.004, right - 0.021].flatMap((y) => [floor - 0.07, roof - 0.06].map((up) => ({ x: box.x, y, width: box.width, depth: 0.025, up, height: 0.07 }))),
  ]));
  add('lining', boxesGeometry([
    ...[inside.y - lining, inside.y + inside.depth].map((y) => ({ x: inside.x, y, width: back - inside.x - 0.05, depth: lining, up: inside.up, height: inside.height })),
    { x: inside.x - lining, y: inside.y, width: lining, depth: inside.depth, up: inside.up, height: inside.height },
    { x: inside.x, y: inside.y, width: inside.width, depth: inside.depth, up: inside.up + inside.height, height: lining },
  ]));
  add('boards', boxesGeometry([{ x: box.x + 0.02, y: box.y + 0.02, width: box.width - 0.02, depth: box.depth - 0.04, up: floor - 0.03, height: 0.03 }]));

  // The doors are folded all the way back against the sides, so their inside shows.
  const leaf = { x: back - inside.depth / 2, width: inside.depth / 2, up: floor + 0.01, height: inside.height, depth: DOOR.thick };
  for (const [y, face] of [[box.y - DOOR.gap - DOOR.thick, -1], [right + DOOR.gap, 1]] as const) {
    add('lining', boxesGeometry([{ ...leaf, y }]));
    const seal = { y: face < 0 ? y - 0.006 : y + DOOR.thick, depth: 0.006 };
    add('dark', boxesGeometry([
      ...[leaf.up, leaf.up + leaf.height - 0.03].map((up) => ({ x: leaf.x, width: leaf.width, up, height: 0.03, ...seal })),
      ...[leaf.x, leaf.x + leaf.width - 0.03].map((x) => ({ x, width: 0.03, up: leaf.up + 0.03, height: leaf.height - 0.06, ...seal })),
    ]));
    add('steel', ...[0.25, 0.9, 1.55].map((up) => rodGeometry(
      { x: back + 0.004, y: face < 0 ? y + 0.02 : y + 0.015, up: floor + up },
      { x: back + 0.004, y: face < 0 ? y + 0.02 : y + 0.015, up: floor + up + 0.12 },
      0.014,
    )));
  }

  // Underneath: two long beams, cross beams, a fuel tank, and a bar that keeps cars from sliding under the back.
  const cab = cabOf(truck);
  const middle = box.y + box.depth / 2;
  add('dark', boxesGeometry([
    ...[-0.42, 0.34].map((y) => ({ x: cab.x + 0.25, y: middle + y, width: back - cab.x - 0.3, depth: 0.08, up: floor - 0.27, height: 0.16 })),
    ...Array.from({ length: detailed ? 7 : 0 }, (_, i) => ({
      ...{ x: box.x + 0.1 + (i * (box.width - 0.3)) / 6, y: box.y + 0.04, up: floor - 0.11 },
      ...{ width: 0.06, depth: box.depth - 0.08, height: 0.08 },
    })),
    { x: back - 0.16, y: box.y + 0.12, width: 0.06, depth: box.depth - 0.24, up: 0.42, height: 0.1 },
    ...[-0.5, 0.45].map((y) => ({ x: back - 0.15, y: middle + y, width: 0.04, depth: 0.05, up: 0.5, height: 0.2 })),
    { x: box.x + 0.5, y: box.y + 0.12, width: 0.62, depth: 0.32, up: 0.38, height: 0.32 },
  ]));
  add('body', boxesGeometry([{ x: back - BEAM.thick, y: box.y + 0.02, width: BEAM.thick, depth: box.depth - 0.04, up: floor - 0.03 - BEAM.height, height: BEAM.height }]));
  const lights = { x: back, width: 0.012, up: floor - 0.03 - BEAM.height + 0.035, height: 0.08 };
  add('red', boxesGeometry([box.y + 0.07, right - 0.07 - 0.14].map((y) => ({ ...lights, y, depth: 0.14 }))));
  add('amber', boxesGeometry([box.y + 0.23, right - 0.23 - 0.08].map((y) => ({ ...lights, y, depth: 0.08 }))));

  // Two tyres next to each other at the back, and one at the front.
  const rear = back - AXLES.rear;
  const front = cab.x + cab.width - AXLES.front;
  for (const side of [-1, 1]) {
    const outer = middle + side * (box.depth / 2 - 0.06);
    for (const [x, y] of [[rear, outer], [rear, outer - side * (WHEEL.width + 0.03)], [front, middle + side * (cab.depth / 2 - 0.02)]] as const) {
      const [near, far] = [y, y - side * WHEEL.width];
      add('dark', disc(x, near, far, WHEEL.radius, detailed));
      add('steel', disc(x, near + side * 0.003, near - side * 0.03, WHEEL.rim, detailed));
      add('dark', disc(x, near + side * 0.03, near, 0.07, detailed));
    }
    add('dark', boxesGeometry([{ x: rear - WHEEL.radius - 0.08, y: Math.min(outer, outer - side * 0.44), width: 0.012, depth: 0.44, up: 0.28, height: 0.45 }]));
  }
  add('dark', rodGeometry({ x: rear, y: box.y + 0.2, up: WHEEL.radius }, { x: rear, y: right - 0.2, up: WHEEL.radius }, 0.06));
  addCab(cab, add);
  return new Map([...parts].map(([finish, models]) => [finish, mergeGeometries(models)]));
}

function folds({ x, y, width, depth }: Box, walls: Pick<Box, 'up' | 'height'>): Box[] {
  const count = Math.floor((width - 0.12) / FOLD.every);
  return Array.from({ length: count }, (_, i) => x + 0.06 + i * FOLD.every).flatMap((from) =>
    [y, y + depth - FOLD.deep].map((side) => ({ x: from, y: side, width: FOLD.width, depth: FOLD.deep, ...walls })),
  );
}

/** A short round thing that lies on its side, such as a wheel, from one y to another. */
function disc(x: number, from: number, to: number, radius: number, detailed: boolean): BufferGeometry {
  return new CylinderGeometry(radius, radius, Math.abs(to - from), detailed ? 32 : 16)
    .rotateX(Math.PI / 2)
    .translate(x, WHEEL.radius, (from + to) / 2);
}

/** The cab, drawn from the side and then made as wide as it has to be. The front is at the low end of x. */
function addCab(cab: Box, add: (finish: TruckFinish, ...models: BufferGeometry[]) => void): void {
  const [rear, left, middle] = [cab.x + cab.width, cab.y, cab.y + cab.depth / 2];
  /** From measurements along the cab, starting at its back, to a place in the store. */
  const at = (along: number, y: number, up: number): Position => ({ x: rear - along, y, up });
  const { height } = cab;
  const nose = { top: 1.27, low: 0.5 };
  const glassLow = 1.42;
  const arch = 0.44;

  const side = new Shape()
    .moveTo(0, nose.low)
    .absarc(AXLES.front, WHEEL.radius, arch, Math.PI - Math.asin((nose.low - WHEEL.radius) / arch), Math.asin((nose.low - WHEEL.radius) / arch), true)
    .lineTo(1.42, nose.low)
    .lineTo(1.45, 0.72)
    .lineTo(1.43, 1.2)
    .quadraticCurveTo(1.42, nose.top, 1.34, nose.top + 0.015)
    .lineTo(1.18, glassLow - 0.05)
    .lineTo(0.96, height - 0.06)
    .quadraticCurveTo(0.94, height, 0.86, height)
    .lineTo(0.05, height - 0.02)
    .quadraticCurveTo(0, height - 0.02, 0, height - 0.08);
  /** Turns something drawn from the side to run across the truck. */
  const upright = (model: BufferGeometry, y: number): BufferGeometry => model.rotateY(Math.PI).translate(rear, 0, y);
  add('cab', upright(new ExtrudeGeometry(side, { depth: cab.depth - 0.03, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 12 }), left + cab.depth - 0.015));

  const pane = new Shape().moveTo(0.22, glassLow).lineTo(0.22, height - 0.16).lineTo(0.87, height - 0.16).lineTo(1.1, glassLow);
  for (const y of [left - 0.002, left + cab.depth + 0.002]) {
    const model = new ShapeGeometry(pane);
    // Seen from outside on either side.
    add('glass', y < middle ? upright(model, y) : mirrored(model).translate(rear, 0, y));
  }
  // The windscreen lies against the slope between the roof and the nose.
  const [top, bottom] = [at(0.985, 0, height - 0.12), at(1.165, 0, glassLow - 0.01)];
  const long = Math.hypot(top.x - bottom.x, top.up - bottom.up);
  const lean = Math.atan2(top.x - bottom.x, top.up - bottom.up);
  add('glass', new PlaneGeometry(cab.depth - 0.2, long)
    .rotateX(-lean)
    .rotateY(-Math.PI / 2)
    .translate((top.x + bottom.x) / 2 - 0.012, (top.up + bottom.up) / 2 + 0.004, middle));

  const front = cab.x;
  add('dark', boxesGeometry([
    // The grille, bumper, wipers, door gaps and mirrors.
    { x: front - 0.008, y: middle - 0.42, width: 0.02, depth: 0.84, up: 0.82, height: 0.26 },
    { x: front - 0.09, y: left - 0.01, width: 0.12, depth: cab.depth + 0.02, up: 0.42, height: 0.2 },
    ...[left - 0.003, left + cab.depth - 0.001].flatMap((y) =>
      [0.15, 1.12].map((along) => ({ x: rear - along, y, width: 0.008, depth: 0.004, up: 0.85, height: along > 1 ? glassLow - 0.87 : height - 1.0 })),
    ),
    ...[left - 0.2, left + cab.depth + 0.04].map((y) => ({ x: rear - 1.12, y, width: 0.05, depth: 0.16, up: 1.5, height: 0.3 })),
  ]));
  add('steel', ...[left - 0.12, left + cab.depth + 0.12].map((y) =>
    rodGeometry(at(1.08, y < middle ? left : left + cab.depth, 1.62), at(1.09, y, 1.62), 0.01)));
  for (const y of [left + 0.17, left + cab.depth - 0.17]) {
    add('lining', new CylinderGeometry(0.085, 0.085, 0.03, 24).rotateZ(Math.PI / 2).translate(front - 0.004, 0.95, y));
  }
  add('amber', boxesGeometry([left + 0.02, left + cab.depth - 0.08].map((y) => ({ x: front - 0.004, y, width: 0.02, depth: 0.06, up: 0.72, height: 0.08 }))));
}

/** Flips a flat model left to right, so that it is seen from the other side. */
function mirrored(model: BufferGeometry): BufferGeometry {
  const flat = model.toNonIndexed().scale(-1, 1, 1);
  const { position } = flat.attributes;
  // Triangles that are flipped have to run the other way around.
  for (let i = 0; i < position!.count; i += 3) {
    const [x, y, z] = [position!.getX(i), position!.getY(i), position!.getZ(i)];
    position!.setXYZ(i, position!.getX(i + 1), position!.getY(i + 1), position!.getZ(i + 1));
    position!.setXYZ(i + 1, x, y, z);
  }
  flat.computeVertexNormals();
  return flat;
}

/** What is painted on the beam below the doors of many Indian trucks, with a made-up number plate below it. */
async function createSign({ box, inside }: Truck): Promise<Mesh> {
  const [words, plate] = ['HORN OK PLEASE', 'KA 00 X 0000'];
  await loadFonts(words + plate);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [512, 256];
  const pen = canvas.getContext('2d')!;
  fill(pen, '#e9eae6', { x: 0, y: 0, width: 512, height: 128 });
  write(pen, words, { x: 14, y: 14, width: 484, height: 100 }, { colour: '#b3201c', weight: 800 });
  fill(pen, '#f2c21b', { x: 0, y: 128, width: 512, height: 128 });
  write(pen, plate, { x: 20, y: 146, width: 472, height: 92 }, { colour: '#17181a', weight: 700 });
  const picture = new CanvasTexture(canvas);
  picture.colorSpace = SRGBColorSpace;
  picture.anisotropy = 4;

  const [back, middle] = [box.x + box.width, box.y + box.depth / 2];
  const strip = (width: number, height: number, up: number, half: 0 | 1, x: number): BufferGeometry => {
    const model = new PlaneGeometry(width, height).rotateY(Math.PI / 2).translate(x, up, middle);
    const { uv } = model.attributes;
    for (let i = 0; i < uv!.count; i++) uv!.setY(i, (uv!.getY(i) + (half === 0 ? 1 : 0)) / 2);
    return model;
  };
  const sign = new Mesh(
    mergeGeometries([
      strip(0.62, BEAM.height - 0.02, inside.up - 0.03 - BEAM.height / 2, 0, back + 0.002),
      strip(PLATE.width, PLATE.height, 0.5, 1, back - 0.098),
    ]),
    new MeshStandardMaterial({ map: picture, roughness: 0.55 }),
  );
  sign.name = 'truck-sign';
  return sign;
}
