import { BoxGeometry, type BufferGeometry, CylinderGeometry, ExtrudeGeometry, LatheGeometry, Path, PlaneGeometry, Shape, Vector2 } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Box, ObjectType, Size } from '../layout/types.ts';
import { binPrint, cartonPrint, COLOUR_CHART, colourPanel, SCALE_PRINT, WOOD } from '../products/carton-art.ts';
import { BIN_LIP, BOX_GRIP } from '../products/handling.ts';
import type { Panel } from '../products/print-layout.ts';
import { boxesGeometry, rodGeometry } from './shapes.ts';
import { seededRandom } from '../random.ts';

// Every model stands in the middle of the floor with its front towards higher y.

/** Thickness of cardboard and moulded plastic, in metres. */
const CARDBOARD = 0.004;
const PLASTIC = 0.004;
const WHOLE_PRINT: Panel = { x: 0, y: 0, width: 1, height: 1 };

/** `detailed` adds holes and slats, which only matter on fast computers. */
export function createEquipmentModel(type: string, { size, inside }: ObjectType, detailed: boolean): BufferGeometry {
  switch (type) {
    case 'crate':
      return crateModel(size, inside!, detailed);
    case 'stool':
      return stoolModel(size);
    case 'carton':
    case 'small-carton':
      return cartonModel(size);
    case 'open-carton':
    case 'open-small-carton':
      return openCartonModel(size);
    case 'milk-crate':
      return milkCrateModel(size, inside!, detailed);
    case 'insulated-box':
    case 'open-insulated-box':
      return insulatedBoxModel(size, inside!, type === 'insulated-box');
    case 'broom-bundle':
      return broomsModel(size, detailed);
    case 'mop-bundle':
      return mopsModel(size, detailed);
    case 'bucket-stack':
      return bucketsModel(size, detailed);
    case 'cardboard-tray':
      return trayModel(size, inside!);
    case 'blue-bin':
      return binModel(size, inside!);
    case 'paper-sign':
      return signModel(size, 0.014);
    case 'name-strip':
      return signModel(size, 0.003);
    case 'steel-table':
      return tableModel(size);
    case 'weighing-scale':
      return scaleModel(size);
    case 'pallet':
    case 'pallet-wide':
      return palletModel(size);
    default:
      throw new Error(`There is no model for "${type}"`);
  }
}

/** A stacking crate, with slatted sides and floor. */
function crateModel(size: Size, hollow: Box, detailed: boolean): BufferGeometry {
  const { width, depth, height } = size;
  const wall = hollow.x;
  const left = -width / 2;
  const back = -depth / 2;
  /** A band all the way around, between two heights. */
  const ring = (up: number, tall: number, thick: number): Box[] => [
    { x: left, y: back, up, width, depth: thick, height: tall },
    { x: left, y: -back - thick, up, width, depth: thick, height: tall },
    { x: left, y: back + thick, up, width: thick, depth: depth - 2 * thick, height: tall },
    { x: -left - thick, y: back + thick, up, width: thick, depth: depth - 2 * thick, height: tall },
  ];
  const floor = { x: left, y: back, up: 0, width, depth, height: hollow.up };
  if (!detailed) return boxesGeometry([floor, ...ring(hollow.up, height - hollow.up, wall)]);

  const rim = 0.035;
  const [bands, bandHeight] = [4, 0.026];
  const step = (height - rim - hollow.up) / bands;
  const inner = wall * 0.6;
  const post = 0.05;
  const along = (length: number, count: number): number[] =>
    Array.from({ length: count }, (_, i) => -length / 2 + ((i + 1) * length) / (count + 1));
  return boxesGeometry([
    ...ring(0, hollow.up, wall),
    ...ring(height - rim, rim, wall),
    // The band below the rim is left out, to leave room for hands.
    ...Array.from({ length: bands - 1 }, (_, i) => ring(hollow.up + (i + 0.5) * step, bandHeight, inner)).flat(),
    ...[left, -left - post].flatMap((x) =>
      [back, -back - wall].map((y) => ({ x, y, up: hollow.up, width: post, depth: wall, height: height - rim - hollow.up })),
    ),
    ...[left, -left - wall].flatMap((x) =>
      [back + wall, -back - post].map((y) => ({ x, y, up: hollow.up, width: wall, depth: post - wall, height: height - rim - hollow.up })),
    ),
    // Ribs from top to bottom.
    ...along(width, 3).flatMap((x) =>
      [back, -back - inner].map((y) => ({ x: x - 0.006, y, up: hollow.up, width: 0.012, depth: inner, height: height - rim - hollow.up })),
    ),
    ...along(depth, 5).flatMap((y) =>
      [left, -left - inner].map((x) => ({ x, y: y - 0.006, up: hollow.up, width: inner, depth: 0.012, height: height - rim - hollow.up })),
    ),
    // The floor.
    ...along(depth, 11).map((y) => ({ x: left + wall, y: y - 0.014, up: 0.006, width: hollow.width, depth: 0.028, height: hollow.up - 0.006 })),
    ...along(width, 2).map((x) => ({ x: x - 0.012, y: back + wall, up: 0, width: 0.024, depth: hollow.depth, height: 0.012 })),
  ]);
}

/** A low crate for milk pouches: closed sides, so that a leaking pouch doesn't drip on the rest, with a handle in each long side. */
function milkCrateModel(size: Size, hollow: Box, detailed: boolean): BufferGeometry {
  const { width, depth, height } = size;
  const [left, back, wall] = [-width / 2, -depth / 2, hollow.x];
  const [rim, hand] = [0.03, { long: 0.11, high: 0.032 }];
  const thin = detailed ? wall * 0.3 : wall;
  const low = height - rim - hand.high;
  // The thin walls are on the inside, so that the ribs stick out.
  const sides = (up: number, tall: number, thick: number): Box[] => [
    { x: left, y: back + wall - thick, up, width, depth: thick, height: tall },
    { x: left, y: -back - wall, up, width, depth: thick, height: tall },
  ];
  const ends = (up: number, tall: number, thick: number, from = back + wall, long = depth - 2 * wall): Box[] => [
    { x: left + wall - thick, y: from, up, width: thick, depth: long, height: tall },
    { x: -left - wall, y: from, up, width: thick, depth: long, height: tall },
  ];
  const beside = (depth - 2 * wall - hand.long) / 2;
  const ribs = (length: number, count: number): number[] => Array.from({ length: count }, (_, i) => -length / 2 + ((i + 1) * length) / (count + 1));
  return boxesGeometry([
    { x: left, y: back, up: 0, width, depth, height: hollow.up },
    ...sides(hollow.up, height - rim - hollow.up, thin),
    ...ends(hollow.up, low - hollow.up, thin),
    // Beside the holes for hands.
    ...ends(low, hand.high, thin, back + wall, beside),
    ...ends(low, hand.high, thin, -back - wall - beside, beside),
    ...sides(height - rim, rim, wall),
    ...ends(height - rim, rim, wall),
    ...(detailed
      ? [
          ...ribs(width, 4).flatMap((x) => [back, -back - wall].map((y) => ({ x: x - 0.005, y, up: hollow.up, width: 0.01, depth: wall, height: height - rim - hollow.up }))),
          ...ribs(depth, 5).flatMap((y) => [left, -left - wall].map((x) => ({ x, y: y - 0.005, up: hollow.up, width: wall, depth: 0.01, height: low - hollow.up }))),
          ...[hollow.up, height * 0.34, height * 0.62].flatMap((up) => [...sides(up, 0.01, wall), ...ends(up, 0.01, wall)]),
        ]
      : []),
  ]);
}

/** A box of grey plastic foam that keeps frozen food cold. */
function insulatedBoxModel({ width, depth, height }: Size, hollow: Box, closed: boolean): BufferGeometry {
  const [corner, bevel] = [0.03, 0.003];
  const lid = 0.035;
  const top = closed ? height - lid : height;
  const outline = <T extends Path>(path: T, inset: number, round = corner): T => roundedPath(path, width - 2 * inset, depth - 2 * inset, round, 0);
  /** A slab with rounded corners, hollow or not, between two heights. */
  const slab = (from: number, to: number, inset: number, hole?: number): BufferGeometry => {
    const shape = outline(new Shape(), inset);
    // The bevel makes the hole smaller, and square goods need the corners.
    if (hole) shape.holes.push(outline(new Path(), hole - bevel, 0.004));
    return new ExtrudeGeometry(shape, { depth: to - from - 2 * bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4 })
      .rotateX(-Math.PI / 2)
      .translate(0, from + bevel, 0);
  };
  const grip = { long: 0.13, high: 0.035, deep: 0.012 };
  return mergeGeometries([
    slab(0, hollow.up, 0.004),
    // The walls get thinner around the grips in both ends.
    slab(hollow.up, BOX_GRIP - grip.high / 2, 0.003, hollow.x),
    slab(BOX_GRIP - grip.high / 2, BOX_GRIP + grip.high / 2, 0.003 + grip.deep, hollow.x),
    slab(BOX_GRIP + grip.high / 2, top, 0.003, hollow.x),
    ...[-1, 1].flatMap((side) => [
      new BoxGeometry(0.012, grip.high, depth - 0.07).translate((side * (width - 0.022)) / 2, BOX_GRIP, 0),
      ...[-1, 1].map((end) =>
        new BoxGeometry((width - grip.long) / 2 - 0.03, grip.high, 0.012).translate((side * (width + grip.long)) / 4 - side * 0.013, BOX_GRIP, (end * (depth - 0.022)) / 2),
      ),
    ].map((part) => part.toNonIndexed())),
    ...(closed ? [slab(top, height, 0.003), slab(top - 0.006, top + 0.004, 0.012)] : []),
  ]);
}

/** Gives a whole model one colour from the chart. */
function coloured(model: BufferGeometry, colour: keyof typeof COLOUR_CHART): BufferGeometry {
  const flat = model.index ? model.toNonIndexed() : model;
  const { x, y } = colourPanel(colour);
  const { uv } = flat.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, x, y);
  return flat;
}

const BRIGHT = ['red', 'green', 'blue', 'yellow'] as const;

/** Stretches a model made of loose parts, so that it is exactly as large as its type says. */
function fitted(model: BufferGeometry, { width, depth, height }: Size): BufferGeometry {
  model.computeBoundingBox();
  const { min, max } = model.boundingBox!;
  return model
    .translate(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2)
    .scale(width / (max.x - min.x), height / (max.y - min.y), depth / (max.z - min.z));
}

/** Soft grass brooms, tied together with string: flat fans of grass on short handles. */
function broomsModel({ width, depth, height }: Size, detailed: boolean): BufferGeometry {
  const random = seededRandom('brooms');
  const [layers, across] = [4, 3];
  const [end, neck] = [depth / 2, depth / 2 - 0.4];
  const parts: BufferGeometry[] = [];
  for (let layer = 0; layer < layers; layer++) {
    for (let i = 0; i < across; i++) {
      const [x, up] = [((i - 1) * width) / 4.4, height * (0.14 + (layer * 0.72) / (layers - 1))];
      const colour = BRIGHT[Math.floor(random() * BRIGHT.length)]!;
      parts.push(
        coloured(rodGeometry({ x: x * 0.8, y: neck - 0.02, up }, { x: x * 0.8, y: end - 0.002, up }, 0.013), colour),
        coloured(rodGeometry({ x: x * 0.8, y: neck - 0.09, up }, { x: x * 0.8, y: neck, up }, 0.019), 'black'),
      );
      // The fan is made of thin bunches that spread out and droop a little.
      const bunches = detailed ? 26 : 5;
      for (let bunch = 0; bunch < bunches; bunch++) {
        const share = (2 * (bunch + 0.5)) / bunches - 1;
        const tip = -end + 0.02 + 0.05 * share ** 2 + 0.04 * random();
        const reach = Math.min(width / 2 - 0.012, Math.max(-width / 2 + 0.012, x * 0.8 + share * width * 0.26));
        const stem = rodGeometry({ x: x * 0.8 + share * 0.012, y: neck - 0.06, up }, { x: reach, y: tip, up: Math.max(0.012, up - 0.012 * random()) }, detailed ? 0.0062 : 0.014);
        parts.push(coloured(stem, bunch % 3 === 0 ? 'straw' : bunch % 3 === 1 ? 'grass' : 'husk'));
      }
    }
  }
  return fitted(mergeGeometries([...parts, ...tied(width * 0.48, height, neck + 0.12), ...tied(width * 0.72, height, neck - 0.22)]), { width, depth, height });
}

/** Cotton mops, tied together with string: long sticks with thick strands at one end. */
function mopsModel({ width, depth, height }: Size, detailed: boolean): BufferGeometry {
  const random = seededRandom('mops');
  const [end, neck] = [depth / 2, -depth / 2 + 0.3];
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const [x, up] = [((i % 3) - 1) * width * 0.27, height * (i < 3 ? 0.27 : 0.73)];
    parts.push(
      coloured(rodGeometry({ x: x * 0.7, y: neck, up }, { x: x * 0.7, y: end - 0.06, up }, 0.012), 'steel'),
      coloured(rodGeometry({ x: x * 0.7, y: end - 0.14, up }, { x: x * 0.7, y: end - 0.002, up }, 0.015), 'blue'),
      coloured(rodGeometry({ x: x * 0.85, y: neck - 0.05, up }, { x: x * 0.7, y: neck + 0.04, up }, 0.026), 'blue'),
    );
    const strands = detailed ? 26 : 6;
    for (let strand = 0; strand < strands; strand++) {
      const [side, rise] = [(random() - 0.5) * 0.085, (random() - 0.5) * 0.06];
      const thick = detailed ? 0.0072 : 0.013;
      const keep = (value: number, most: number): number => Math.max(thick, Math.min(most - thick, value));
      const middle = { x: keep(x + side + width / 2, width) - width / 2, y: neck - 0.15, up: keep(up + rise, height) };
      const tip = { x: keep(x + side * 1.2 + (random() - 0.5) * 0.03 + width / 2, width) - width / 2, y: -end + 0.002 + 0.05 * random(), up: keep(up + rise * 1.1 - 0.012, height) };
      const colour = strand % 4 === 0 ? 'wool' : 'cotton';
      parts.push(
        coloured(rodGeometry({ x: x * 0.85 + side * 0.3, y: neck - 0.03, up: up + rise * 0.3 }, middle, thick), colour),
        coloured(rodGeometry(middle, tip, thick), colour),
      );
    }
  }
  return fitted(mergeGeometries([...parts, ...tied(width * 0.5, height, 0.1), ...tied(width * 0.5, height, end - 0.25)]), { width, depth, height });
}

/** A loop of string around a bundle. */
function tied(width: number, height: number, y: number): BufferGeometry[] {
  const [half, thick] = [width / 2, 0.003];
  const corners = [[-half, thick], [half, thick], [half, height - thick], [-half, height - thick]] as const;
  return corners.map(([x, up], i) => {
    const [nextX, nextUp] = corners[(i + 1) % 4]!;
    return coloured(rodGeometry({ x, y, up }, { x: nextX, y, up: nextUp }, thick), 'string');
  });
}

/** Plastic buckets that stand in each other, so that only the rims of the upper ones show. */
function bucketsModel({ width, height }: Size, detailed: boolean): BufferGeometry {
  const [count, tall, wide] = [6, 0.27, width / 2];
  const step = (height - tall) / (count - 1);
  const colours = ['blue', 'red', 'green', 'pink', 'yellow', 'blue'] as const;
  const sides = detailed ? 40 : 16;
  const wall = 0.003;
  return mergeGeometries(colours.flatMap((colour, i) => {
    const base = i * step;
    const at = (share: number): number => wide * (0.72 + 0.22 * share);
    // Drawn from the middle outwards: up the outside, over the rim and down the inside.
    // Points that are there twice give a sharp edge.
    const outline = [
      ...[[0, 0], [at(0), 0], [at(0), 0], [at(1), tall - 0.03], [at(1), tall - 0.03], [wide, tall - 0.028], [wide, tall]] as const,
      ...[[at(1) - wall, tall], [at(0) - wall, wall * 2], [at(0) - wall, wall * 2], [0, wall * 2]] as const,
    ];
    const bucket = new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), sides).translate(0, base, 0);
    const handle = [-1, 1].map((side) => new CylinderGeometry(0.011, 0.011, 0.014, 12).rotateZ(Math.PI / 2).translate(side * (wide - 0.008), base + tall - 0.045, 0));
    return [coloured(bucket, colour), ...handle.map((part) => coloured(part, 'steel'))];
  }));
}

/** The moulded stool found in every Indian shop: four leaning sides, cut away into legs. */
function stoolModel({ width, height }: Size): BufferGeometry {
  const foot = width / 2;
  const seat = { half: width * 0.39, thick: 0.02, corner: 0.03 };
  const top = height - seat.thick;
  const lean = Math.atan((foot - seat.half) / top);
  const slope = top / Math.cos(lean);

  const side = new Shape()
    .moveTo(-foot, 0)
    .lineTo(-foot * 0.72, 0)
    .lineTo(-foot * 0.62, slope * 0.36)
    .quadraticCurveTo(-foot * 0.58, slope * 0.48, 0, slope * 0.48)
    .quadraticCurveTo(foot * 0.58, slope * 0.48, foot * 0.62, slope * 0.36)
    .lineTo(foot * 0.72, 0)
    .lineTo(foot, 0)
    .lineTo(seat.half, slope)
    .lineTo(-seat.half, slope);
  side.holes.push(roundedPath(new Path(), foot * 0.92, slope * 0.22, 0.02, slope * 0.74));
  const panel = new ExtrudeGeometry(side, { depth: PLASTIC, bevelEnabled: false, curveSegments: 6 })
    .translate(0, 0, -PLASTIC)
    .rotateX(-lean)
    .translate(0, 0, foot);

  const cushion = roundedPath(new Shape(), seat.half * 2, seat.half * 2, seat.corner, 0);
  // The slot to carry it by.
  cushion.holes.push(roundedPath(new Path(), 0.08, 0.024, 0.011, 0));
  const lid = new ExtrudeGeometry(cushion, {
    ...{ depth: seat.thick - 0.006, bevelSize: 0.004, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 4 },
  })
    .rotateX(-Math.PI / 2)
    .translate(0, top + 0.003, 0);

  return mergeGeometries([...[0, 1, 2, 3].map((turn) => panel.clone().rotateY((turn * Math.PI) / 2)), lid]);
}

function roundedPath<T extends Path>(path: T, width: number, height: number, corner: number, middle: number): T {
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
function onPanel({ x, y, width, height }: Panel, across: number, down: number): [number, number] {
  return [x + width * across, y + height * down];
}

/** The part of the print on each face of a box. */
interface Faces {
  right?: Panel;
  left?: Panel;
  top?: Panel;
  bottom?: Panel;
  front?: Panel;
  back?: Panel;
}

function printedBox({ width, depth, height }: Size, faces: Faces, plain: Panel): BufferGeometry {
  const geometry = new BoxGeometry(width, height, depth);
  // Four corners per face, in this order.
  const panels = [faces.right, faces.left, faces.top, faces.bottom, faces.front, faces.back];
  const { uv } = geometry.attributes;
  for (let i = 0; i < uv!.count; i++) {
    uv!.setXY(i, ...onPanel(panels[Math.floor(i / 4)] ?? plain, uv!.getX(i), 1 - uv!.getY(i)));
  }
  return geometry;
}

function cartonModel(size: Size): BufferGeometry {
  const { front, side, top, plain } = cartonPrint(size);
  return printedBox(size, { front, back: front, left: side, right: side, top }, plain).translate(0, size.height / 2, 0);
}

/** A carton with its flaps folded out, ready to be unpacked. */
function openCartonModel(size: Size): BufferGeometry {
  const { width, depth, height } = size;
  const { front, side, plain } = cartonPrint(size);
  const wall = CARDBOARD;
  const sides = { width: wall, depth: depth - 2 * wall, height };
  const flap = (length: number, angle: number, turn: number, out: number): BufferGeometry =>
    printedBox({ width: length - 0.004, depth: wall, height: depth / 2 }, {}, plain)
      .translate(0, -depth / 4, 0)
      .rotateX(-angle)
      .translate(0, height - wall / 2, out + wall / 2)
      .rotateY(turn);
  return mergeGeometries([
    printedBox({ width, depth, height: wall }, {}, plain).translate(0, wall / 2, 0),
    printedBox({ width, depth: wall, height }, { front }, plain).translate(0, height / 2, (depth - wall) / 2),
    printedBox({ width, depth: wall, height }, { back: front }, plain).translate(0, height / 2, -(depth - wall) / 2),
    printedBox(sides, { right: side }, plain).translate((width - wall) / 2, height / 2, 0),
    printedBox(sides, { left: side }, plain).translate(-(width - wall) / 2, height / 2, 0),
    // No two flaps hang at the same angle.
    flap(width, 0.28, 0, depth / 2),
    flap(width, 0.62, Math.PI, depth / 2),
    flap(depth, 0.45, Math.PI / 2, width / 2),
    flap(depth, 0.2, -Math.PI / 2, width / 2),
  ]);
}

/** Planks across three beams, with openings for the forks of a pallet truck. The front beam also carries the labels. */
function palletModel({ width, depth, height }: Size): BufferGeometry {
  const plank = { wide: 0.1, top: 0.022, bottom: 0.018 };
  const beam = { thick: 0.045, foot: 0.11, up: height - plank.top - 0.05 };
  let strip = 0;
  /** Lies along the x axis around the middle of its base, which is at height `up`. */
  const board = (long: number, thick: number, tall: number, up: number): BufferGeometry => {
    strip = (strip + 1) % WOOD.strips;
    const look = { x: 0, y: strip / WOOD.strips, width: long / WOOD.length, height: 1 / WOOD.strips };
    return printedBox({ width: long, depth: thick, height: tall }, {}, look).translate(0, up + tall / 2, 0);
  };
  /** The middles of a number of things that fill a length from edge to edge. */
  const spread = (length: number, size: number, count: number): number[] =>
    Array.from({ length: count }, (_, i) => -length / 2 + size / 2 + (i * (length - size)) / (count - 1));

  const planks = (count: number, tall: number, up: number): BufferGeometry[] =>
    spread(width, plank.wide, count).map((x) => board(depth, plank.wide, tall, up).rotateY(Math.PI / 2).translate(x, 0, 0));
  return mergeGeometries([
    ...planks(Math.round(width / 0.145), plank.top, height - plank.top),
    ...planks(3, plank.bottom, 0),
    ...spread(depth, beam.thick, 3).flatMap((y) => [
      board(width, beam.thick, height - plank.top - beam.up, beam.up).translate(0, 0, y),
      ...spread(width, beam.foot, 3).map((x) =>
        board(beam.foot, beam.thick, beam.up - plank.bottom, plank.bottom).translate(x, 0, y),
      ),
    ]),
  ]);
}

/** A cut-open carton that keeps packets together: high at the back and low at the front. */
function trayModel(size: Size, hollow: Box): BufferGeometry {
  const { depth, height } = size;
  const lip = 0.028;
  // Drawn from the side, with the front on the right.
  const side = new Shape()
    .moveTo(-depth / 2, 0)
    .lineTo(depth / 2, 0)
    .lineTo(depth / 2, lip)
    .lineTo(depth * 0.36, lip + 0.012)
    .lineTo(-depth * 0.12, height)
    .lineTo(-depth / 2, height);
  return openFrontModel(size, hollow, side, lip, { front: WHOLE_PRINT, plain: WHOLE_PRINT });
}

/** A bin of corrugated plastic for loose things. Its sides slope down to the front, and one corner at the back sticks up. */
function binModel(size: Size, hollow: Box): BufferGeometry {
  const { depth, height } = size;
  const back = height - 0.025;
  const side = new Shape()
    .moveTo(-depth / 2, 0)
    .lineTo(depth / 2, 0)
    .lineTo(depth / 2, BIN_LIP)
    .lineTo(depth * 0.46, BIN_LIP)
    .lineTo(-depth * 0.1, back)
    .lineTo(-depth * 0.42, back)
    .lineTo(-depth / 2, height);
  return openFrontModel(size, hollow, side, BIN_LIP, binPrint(size, BIN_LIP));
}

/** A container that is lower at the front. `side` is the outline of its sides, with the front on the right. */
function openFrontModel(size: Size, hollow: Box, side: Shape, lip: number, print: { front: Panel; plain: Panel }): BufferGeometry {
  const { width, depth, height } = size;
  const wall = hollow.x;
  const { front, plain } = print;
  const plate = new ExtrudeGeometry(side, { depth: wall, bevelEnabled: false }).rotateY(-Math.PI / 2);
  const { uv } = plate.attributes;
  // Lengths become places on the plain part of the print.
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, ...onPanel(plain, uv!.getX(i) / depth + 0.5, uv!.getY(i) / depth));
  const inner = width - 2 * wall;
  return mergeGeometries([
    plate.clone().translate(-width / 2 + wall, 0, 0),
    plate.clone().translate(width / 2, 0, 0),
    ...[
      printedBox({ width: inner, depth, height: hollow.up }, {}, plain).translate(0, hollow.up / 2, 0),
      printedBox({ width: inner, depth: wall, height }, {}, plain).translate(0, height / 2, -(depth - wall) / 2),
      printedBox({ width: inner, depth: wall, height: lip }, { front }, plain).translate(0, lip / 2, (depth - wall) / 2),
    ].map((part) => part.toNonIndexed()),
  ]);
}

/** A steel table with a shelf below the top. */
function tableModel({ width, depth, height }: Size): BufferGeometry {
  const [sheet, leg, edge] = [0.002, 0.03, 0.035];
  const [left, back] = [-width / 2, -depth / 2];
  const shelf = (up: number): Box[] => [
    { x: left, y: back, up: up - sheet, width, depth, height: sheet },
    { x: left, y: back, up: up - edge, width, depth: sheet, height: edge - sheet },
    { x: left, y: -back - sheet, up: up - edge, width, depth: sheet, height: edge - sheet },
    { x: left, y: back + sheet, up: up - edge, width: sheet, depth: depth - 2 * sheet, height: edge - sheet },
    { x: -left - sheet, y: back + sheet, up: up - edge, width: sheet, depth: depth - 2 * sheet, height: edge - sheet },
  ];
  const legs = [left + sheet, -left - sheet - leg].flatMap((x) =>
    [back + sheet, -back - sheet - leg].map((y): Box => ({ x, y, up: 0, width: leg, depth: leg, height: height - sheet })),
  );
  return boxesGeometry([...shelf(height), ...shelf(0.22), ...legs]);
}

/** A counter scale: a body that slopes down to its panel at the front, with a steel tray on top. */
function scaleModel({ width, depth, height }: Size): BufferGeometry {
  const { body, tray, panel } = SCALE_PRINT;
  const [foot, front, step] = [0.012, 0.045, 0.1];
  const top = height - 0.022;
  const [half, back, ahead] = [width / 2 - 0.006, -depth / 2, depth / 2];
  // Drawn from the side, with the front on the right.
  const side = new Shape().moveTo(back, foot).lineTo(ahead, foot).lineTo(ahead, front).lineTo(ahead - step, top).lineTo(back, top);
  const shell = new ExtrudeGeometry(side, { depth: 2 * half, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(half, 0, 0);
  const { uv } = shell.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, ...onPanel(body, 0.5, 0.5));

  const slope = Math.hypot(step, top - front);
  const keys = new PlaneGeometry(2 * half - 0.012, slope - 0.008)
    .rotateX(Math.atan2(top - front, step) - Math.PI / 2)
    .translate(0, (top + front) / 2 + 0.0006, ahead - step / 2 + 0.0006);
  for (let i = 0; i < keys.attributes.uv!.count; i++) {
    keys.attributes.uv!.setXY(i, ...onPanel(panel, keys.attributes.uv!.getX(i), 1 - keys.attributes.uv!.getY(i)));
  }
  const part = (size: Size, look: Panel, x: number, up: number, y: number): BufferGeometry =>
    printedBox(size, {}, look).translate(x, up + size.height / 2, y);
  const plate = { width, depth: depth - step - 0.01, height: 0.014 };
  const middle = back + plate.depth / 2;
  return mergeGeometries(
    [
      shell,
      keys,
      part({ width: 0.12, depth: 0.12, height: height - plate.height - top }, body, 0, top, middle),
      part(plate, tray, 0, height - plate.height, middle),
      ...[-1, 1].flatMap((x) => [-1, 1].map((y) => part({ width: 0.03, depth: 0.03, height: foot }, body, x * (half - 0.03), 0, y * (ahead - 0.03)))),
    ].map((each) => (each.index ? each.toNonIndexed() : each)),
  );
}

/** Paper that hangs from its taped top edge and curls towards the aisle. */
function signModel({ width, height }: Size, curl: number): BufferGeometry {
  const geometry = new PlaneGeometry(width, height, 4, 6).translate(0, height / 2, 0);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position!.count; i++) {
    const down = 1 - position!.getY(i) / height;
    const side = (2 * position!.getX(i)) / width;
    position!.setZ(i, curl * down ** 2 * (1 + 0.5 * side));
    uv!.setY(i, (down * height) / width);
  }
  geometry.computeVertexNormals();
  return geometry;
}
