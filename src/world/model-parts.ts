import {
  BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, LatheGeometry, MathUtils, type Path, PlaneGeometry, QuadraticBezierCurve3, TubeGeometry, Vector2, Vector3,
} from 'three/webgpu';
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
  return painted(model, colourPanel(colour));
}

/** Gives a whole model the colour in the middle of a part of its print. */
export function painted(model: BufferGeometry, panel: Panel): BufferGeometry {
  const flat = loosened(model);
  const { uv } = flat.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, ...onPanel(panel, 0.5, 0.5));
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

/** One cross-section of a smooth body. */
export interface Section {
  /** Where it is: towards the front, or up for bodies that stand. */
  at: number;
  /** Its middle: up, or towards the front for bodies that stand. */
  middle: number;
  width: number;
  /** From bottom to top, or from back to front for bodies that stand. */
  thick: number;
}

interface Smoothness {
  /** 2 makes every section an ellipse. The higher, the more they look like boxes. */
  square?: number;
  /** How far the left and right edges are swept back. */
  swept?: number;
  detailed: boolean;
}

/** A smooth body through a number of cross-sections, such as a fuel tank. They run from the back to the front, or from the bottom to the top. */
export function moulded(sections: Section[], along: 'y' | 'up', { square = 2.6, swept = 0, detailed }: Smoothness): BufferGeometry {
  const [sides, steps] = detailed ? [28, 5] : [12, 2];
  const smooth = (name: keyof Section, share: number): number => {
    const place = share * (sections.length - 1);
    const i = Math.min(sections.length - 2, Math.floor(place));
    const [before, from, to, after] = [i - 1, i, i + 1, i + 2].map((j) => sections[MathUtils.clamp(j, 0, sections.length - 1)]![name]) as [number, number, number, number];
    // Half as bendy as usual, so that it doesn't swing out past a section.
    return hermite(place - i, from, to, (to - before) / 3, (after - from) / 3);
  };
  const rounded = (value: number): number => Math.sign(value) * Math.abs(value) ** (2 / square);
  const rings = Array.from({ length: (sections.length - 1) * steps + 1 }, (_, i, share = i / ((sections.length - 1) * steps)) =>
    Array.from({ length: sides + 1 }, (_, j): [number, number, number] => {
      const turn = (j / sides) * 2 * Math.PI;
      const x = (smooth('width', share) / 2) * rounded(Math.cos(turn));
      const other = smooth('middle', share) + (smooth('thick', share) / 2) * rounded(Math.sin(turn)) - swept * Math.abs(rounded(Math.cos(turn))) ** 2;
      const at = smooth('at', share);
      return along === 'y' ? [x, other, at] : [x, at, other];
    }));
  const faces: number[] = [];
  const corner = (ring: number, j: number): number => ring * (sides + 1) + j;
  for (let ring = 0; ring < rings.length - 1; ring++) {
    for (let j = 0; j < sides; j++) {
      const [a, b, c, d] = [corner(ring, j), corner(ring, j + 1), corner(ring + 1, j + 1), corner(ring + 1, j)];
      faces.push(...(along === 'y' ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
    }
  }
  const skin = surface(rings.flat(2), faces);
  const cap = (ring: [number, number, number][], first: boolean): BufferGeometry => {
    const middle = [0, 1, 2].map((axis) => ring.slice(1).reduce((sum, point) => sum + point[axis]!, 0) / sides);
    return surface([...middle, ...ring.flat()], ring.slice(1).flatMap((_, j) => (first === (along === 'y') ? [0, j + 2, j + 1] : [0, j + 1, j + 2])));
  };
  return joined([skin, cap(rings[0]!, true), cap(rings.at(-1)!, false)]);
}

function hermite(t: number, from: number, to: number, slopeFrom: number, slopeTo: number): number {
  return (2 * t ** 3 - 3 * t ** 2 + 1) * from + (t ** 3 - 2 * t ** 2 + t) * slopeFrom + (-2 * t ** 3 + 3 * t ** 2) * to + (t ** 3 - t ** 2) * slopeTo;
}

function surface(points: number[], corners: number[]): BufferGeometry {
  const model = new BufferGeometry();
  model.setAttribute('position', new Float32BufferAttribute(points, 3));
  model.setAttribute('uv', new Float32BufferAttribute(new Float32Array((points.length / 3) * 2), 2));
  model.setIndex(corners);
  model.computeVertexNormals();
  return model;
}
