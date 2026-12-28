import { BoxGeometry, type BufferGeometry, CylinderGeometry, LatheGeometry, type Path, PlaneGeometry, QuadraticBezierCurve3, TubeGeometry, Vector2, Vector3 } from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Position, Size } from '../layout/types.ts';
import { type Colour, colourPanel } from '../products/colour-chart.ts';
import type { Panel } from '../products/print-layout.ts';
import { rodGeometry } from './shapes.ts';

// The building blocks of the models. Places are on the floor plan: x to the right, y to the front, and up.

type Place = Partial<Position>;

/** Joins parts of any shape. */
export function joined(parts: BufferGeometry[]): BufferGeometry {
  return mergeGeometries(parts.map(loosened));
}

/** Gives every triangle its own corners, so that any shapes can be joined. */
function loosened(model: BufferGeometry): BufferGeometry {
  return model.index ? model.toNonIndexed() : model;
}

/** Gives a whole model one colour from the chart. */
export function coloured(model: BufferGeometry, colour: Colour): BufferGeometry {
  const flat = loosened(model);
  const { x, y } = colourPanel(colour);
  const { uv } = flat.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, x, y);
  return flat;
}

/** Stretches a model made of loose parts, so that it is exactly as large as its type says. */
export function fitted(model: BufferGeometry, { width, depth, height }: Size): BufferGeometry {
  model.computeBoundingBox();
  const { min, max } = model.boundingBox!;
  return model
    .translate(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2)
    .scale(width / (max.x - min.x), height / (max.y - min.y), depth / (max.z - min.z));
}

export function roundedPath<T extends Path>(path: T, width: number, height: number, corner: number, middle: number): T {
  const [right, top, bottom] = [width / 2, middle + height / 2, middle - height / 2];
  path.moveTo(-right + corner, bottom);
  path.lineTo(right - corner, bottom);
  path.quadraticCurveTo(right, bottom, right, bottom + corner);
  path.lineTo(right, top - corner);
  path.quadraticCurveTo(right, top, right - corner, top);
  path.lineTo(-right + corner, top);
  path.quadraticCurveTo(-right, top, -right, top - corner);
  path.lineTo(-right, bottom + corner);
  path.quadraticCurveTo(-right, bottom, -right + corner, bottom);
  return path;
}

/** A place on a panel, given from 0 to 1 across and down it, as a place on the whole print. */
export function onPanel({ x, y, width, height }: Panel, across: number, down: number): [number, number] {
  return [x + width * across, y + height * down];
}

/** The part of the print on each face of a box. */
export interface Faces {
  right?: Panel;
  left?: Panel;
  top?: Panel;
  bottom?: Panel;
  front?: Panel;
  back?: Panel;
}

export function printedBox({ width, depth, height }: Size, faces: Faces, plain: Panel): BufferGeometry {
  const geometry = new BoxGeometry(width, height, depth);
  // Four corners per face, in this order.
  const panels = [faces.right, faces.left, faces.top, faces.bottom, faces.front, faces.back];
  const { uv } = geometry.attributes;
  for (let i = 0; i < uv!.count; i++) {
    uv!.setXY(i, ...onPanel(panels[Math.floor(i / 4)] ?? plain, uv!.getX(i), 1 - uv!.getY(i)));
  }
  return geometry;
}

/** A box in one colour. `at` is the middle of its base. */
export function block({ width, depth, height }: Size, { x = 0, y = 0, up = 0 }: Place, colour: Colour): BufferGeometry {
  return coloured(new BoxGeometry(width, height, depth), colour).translate(x, up + height / 2, y);
}

/** The same, with rounded edges. They are only worth drawing on fast computers. */
export function smoothBlock(size: Size, at: Place, colour: Colour, corner: number, detailed: boolean): BufferGeometry {
  if (!detailed) return block(size, at, colour);
  const { width, depth, height } = size;
  const { x = 0, y = 0, up = 0 } = at;
  return coloured(new RoundedBoxGeometry(width, height, depth, 2, corner), colour).translate(x, up + height / 2, y);
}

export function rod(from: Position, to: Position, radius: number, colour: Colour): BufferGeometry {
  return coloured(rodGeometry(from, to, radius), colour);
}

/** A tube through a number of points, bent at each one. `corner` is how far before a point the bend begins. */
export function bentRod(points: Position[], radius: number, corner: number, colour: Colour): BufferGeometry {
  const line = points.map(({ x, y, up }) => new Vector3(x, up, y));
  const towards = (from: Vector3, to: Vector3): Vector3 => from.clone().add(to.clone().sub(from).setLength(corner));
  const place = ({ x, y, z }: Vector3): Position => ({ x, y: z, up: y });
  return joined(line.slice(1).flatMap((point, i) => {
    const [before, after] = [line[i]!, line[i + 2]];
    const start = i === 0 ? before : towards(before, point);
    const end = after ? towards(point, before) : point;
    return [
      rod(place(start), place(end), radius, colour),
      ...(after ? [coloured(new TubeGeometry(new QuadraticBezierCurve3(end, point, towards(point, after)), 6, radius, 12), colour)] : []),
    ];
  }));
}

/** A round slab that faces along one of the axes, by its middle. */
export function disc(radius: number, thick: number, along: 'x' | 'y' | 'up', { x = 0, y = 0, up = 0 }: Place, colour: Colour, sides = 24): BufferGeometry {
  const slab = new CylinderGeometry(radius, radius, thick, sides);
  if (along === 'x') slab.rotateZ(Math.PI / 2);
  if (along === 'y') slab.rotateX(Math.PI / 2);
  return coloured(slab, colour).translate(x, up, y);
}

/** Something round that stands up, drawn by its outline from the bottom to the top: how wide it is at each height. */
export function turnedShape(outline: (readonly [radius: number, up: number])[], colour: Colour, sides = 24): BufferGeometry {
  // Points that are there twice give a sharp edge.
  return coloured(new LatheGeometry(outline.flatMap(([x, y]) => [new Vector2(x, y), new Vector2(x, y)]), sides), colour);
}

/** A flat picture that faces the front, by the middle of its lower edge. `lean` is how far its top leans back, in radians. */
export function pictured(width: number, height: number, panel: Panel, { x = 0, y = 0, up = 0 }: Place, lean = 0): BufferGeometry {
  const plane = new PlaneGeometry(width, height).translate(0, height / 2, 0);
  const { uv } = plane.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, ...onPanel(panel, uv!.getX(i), 1 - uv!.getY(i)));
  return plane.rotateX(-lean).translate(x, up, y);
}

/** A small swivel wheel on its fork, for things that roll. `at` is the point where it touches the floor. */
export function castor(radius: number, wide: number, top: number, { x = 0, y = 0 }: Place): BufferGeometry[] {
  const fork = { width: 0.004, depth: radius * 0.9, height: top - radius * 0.7 };
  return [
    disc(radius, wide, 'x', { x, y, up: radius }, 'rubber'),
    disc(radius * 0.62, wide + 0.002, 'x', { x, y, up: radius }, 'grey'),
    ...[-1, 1].map((side) => block(fork, { x: x + side * (wide / 2 + 0.005), y, up: radius * 0.7 }, 'steel')),
    block({ width: wide + 0.02, depth: radius * 1.3, height: 0.006 }, { x, y, up: top - 0.006 }, 'steel'),
  ];
}

/** A loop of string around a bundle. */
export function tied(width: number, height: number, y: number): BufferGeometry[] {
  const [half, thick] = [width / 2, 0.003];
  const corners = [[-half, thick], [half, thick], [half, height - thick], [-half, height - thick]] as const;
  return corners.map(([x, up], i) => {
    const [nextX, nextUp] = corners[(i + 1) % 4]!;
    return rod({ x, y, up }, { x: nextX, y, up: nextUp }, thick, 'string');
  });
}
