import { readFileSync } from 'node:fs';
import { flatPacketsOf, packetScale, packOf } from '../../src/products/catalogue.ts';
import { NECK } from '../../src/products/handling.ts';
import type { Product } from '../../src/products/types.ts';
import type { Box, HandleDesign, ObjectType, Position, Size, StackDesign } from '../../src/layout/types.ts';
import { readModels } from '../../src/world/model-file.ts';

/**
 * What something feels like to other things. Boxes stand on the origin. Hulls
 * are stretched tightly around their points, like shrink wrap.
 */
export type Shape =
  | { kind: 'box'; size: Size }
  | Crate
  | { kind: 'hull'; points: Position[] };

/** Hollow, with goods up to a height above its base. Some have a foot that fits into the rim of the one below, and holes to hold them by. */
export interface Crate {
  kind: 'crate';
  size: Size;
  wall: number;
  floor: number;
  goods: number;
  stacks?: StackDesign;
  handles?: HandleDesign;
}

/** Corners around the outline of anything round. */
const SIDES = 16;
/** The most points in a hull. More are slower and hardly any closer to the real shape. Loose pieces come in hundreds. */
const MOST_POINTS = { packet: 90, piece: 32 } as const;
/** Film gives way a little, so packets lie closer together than their outsides. */
const SOFT = 0.94;
/** Goods are one solid block. It stays this far from the handles, where fingers would push packets aside. */
const FINGERS = 0.03;
/** Without a foot, crates stand on their walls, so their floor stays clear of what is below. */
const FLOOR_LIFT = 0.002;

type Models = Map<string, Position[]>;

const read = async (name: string): Promise<Models> => {
  const file = readFileSync(new URL(`../../public/models/${name}.glb`, import.meta.url));
  const models = await readModels(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
  return new Map(
    [...models].map(([key, { attributes: { position } }]) => [
      key,
      Array.from({ length: position!.count }, (_, i) => ({ x: position!.getX(i), y: position!.getZ(i), up: position!.getY(i) })),
    ]),
  );
};

const [PACKETS, PRODUCE] = await Promise.all([read('packets'), read('produce')]);

/** `look` chooses the model of a packet, or the size of a loose piece. */
export function productShape(product: Product, look: number): Shape {
  const { size } = product;
  const { shape } = packOf(product);
  if (shape === 'box' || shape === 'case') return { kind: 'box', size };
  if (shape === 'packet') {
    const { width, depth, height } = packetScale(product);
    const points = found(PACKETS, flatPacketsOf(product)[look]!.model).map(({ x, y, up }) => ({ x: x * width, y: y * depth, up: up * height }));
    const { low, high } = extentsOf(points);
    const middle = { x: (low.x + high.x) / 2, y: (low.y + high.y) / 2 };
    return hull(points.map(({ x, y, up }) => ({ x: middle.x + (x - middle.x) * SOFT, y: middle.y + (y - middle.y) * SOFT, up: up * SOFT })), MOST_POINTS.packet);
  }
  if (shape === 'produce') {
    const points = [...PRODUCE].filter(([name]) => name.startsWith(`${product.id}/0`)).flatMap(([, each]) => each);
    if (points.length === 0) throw new Error(`"${product.id}" is missing from produce.glb`);
    return hull(points.map(({ x, y, up }) => ({ x: x * look, y: y * look, up: up * look })), MOST_POINTS.piece);
  }
  const ring = (share: number, up: number): Position[] =>
    Array.from({ length: SIDES }, (_, i) => {
      const angle = (i / SIDES) * 2 * Math.PI;
      return { x: (Math.cos(angle) * share * size.width) / 2, y: (Math.sin(angle) * share * size.depth) / 2, up: up * size.height };
    });
  const { width: neck } = NECK.bottle;
  return { kind: 'hull', points: shape === 'bottle' ? [...ring(1, 0), ...ring(1, 0.68), ...ring(neck, 1)] : [...ring(1, 0), ...ring(1, 1)] };
}

/** For crates, boxes and cartons. `goods` is how high they are filled. */
export function containerShape(type: ObjectType, goods: number): Shape {
  const { size, inside } = type;
  return inside && inside.up + inside.height >= size.height - 1e-6 ? openShape(type, goods) : { kind: 'box', size };
}

/** Anything hollow, without its lid. */
export function openShape({ size, inside, stacks, handles }: ObjectType, goods: number): Crate {
  return { kind: 'crate', size, wall: inside!.x, floor: inside!.up, goods, ...(stacks && { stacks }), ...(handles && { handles }) };
}

/** The solid boxes that a crate is made of. As few as possible, because every one of them takes time to simulate. */
export function crateParts({ size, wall, floor, goods, stacks, handles }: Crate): Box[] {
  const { width, depth, height } = size;
  /** The space between two heights, as far from the outside as `inset`. */
  const block = (from: number, to: number, inset: number): Box => ({
    ...{ x: inset - width / 2, y: inset - depth / 2, up: from },
    ...{ width: width - 2 * inset, depth: depth - 2 * inset, height: to - from },
  });
  /** The four walls between two heights: both short ends, and both long sides between them. A gap leaves room for handles. */
  const walls = (from: number, to: number, gap?: HandleDesign): Box[] => {
    const { x, y, up, ...whole } = block(from, to, 0);
    const split = (long: number, start: number, hole: number): { start: number; long: number }[] =>
      hole ? [{ start, long: (long - hole) / 2 }, { start: start + (long + hole) / 2, long: (long - hole) / 2 }] : [{ start, long }];
    return [
      ...split(width, x, gap?.ends ? gap.long : 0).flatMap((part) =>
        [y, -y - wall].map((place) => ({ ...whole, x: part.start, y: place, up, width: part.long, depth: wall }))),
      ...split(depth - 2 * wall, y + wall, gap?.long ?? 0).flatMap((part) =>
        [x, -x - wall].map((place) => ({ ...whole, x: place, y: part.start, up, width: wall, depth: part.long }))),
    ];
  };
  const top = Math.max(floor, goods);
  if (!stacks || !handles) return [...walls(0, height), block(FLOOR_LIFT, top, wall)];
  // Below the handles, a full crate is as solid as a box.
  const solid = Math.min(top, handles.up);
  const under = handles.up + handles.height;
  return [
    block(0, stacks.into, wall + stacks.play),
    block(stacks.into, solid, 0),
    ...(solid < handles.up ? walls(solid, handles.up) : []),
    ...(top > handles.up ? [block(handles.up, top, wall + FINGERS)] : []),
    ...walls(handles.up, under, handles),
    ...walls(under, height),
  ];
}

export function shapePoints(shape: Shape): Position[] {
  if (shape.kind === 'hull') return shape.points;
  const { width, depth, height } = shape.size;
  return [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [0, height].map((up) => ({ x: (x * width) / 2, y: (y * depth) / 2, up }))));
}

export function extentsOf(points: Position[]): { low: Position; high: Position } {
  const end = (pick: (...values: number[]) => number): Position => ({
    x: points.reduce((most, { x }) => pick(most, x), points[0]!.x),
    y: points.reduce((most, { y }) => pick(most, y), points[0]!.y),
    up: points.reduce((most, { up }) => pick(most, up), points[0]!.up),
  });
  return { low: end(Math.min), high: end(Math.max) };
}

/** Keeps only the points that stick out furthest in any of many directions. */
function hull(points: Position[], most: number): Shape {
  const furthest = Array.from({ length: most }, (_, i) => {
    const up = 1 - (2 * i + 1) / most;
    const across = Math.sqrt(1 - up * up);
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    const direction = { x: across * Math.cos(angle), y: across * Math.sin(angle), up };
    let [best, longest] = [points[0]!, -Infinity];
    for (const point of points) {
      const reach = point.x * direction.x + point.y * direction.y + point.up * direction.up;
      if (reach > longest) [best, longest] = [point, reach];
    }
    return best;
  });
  return { kind: 'hull', points: [...new Set(furthest)] };
}

function found(models: Models, name: string): Position[] {
  const points = models.get(name);
  if (!points) throw new Error(`"${name}" is missing. Run "npm run packets"`);
  return points;
}
