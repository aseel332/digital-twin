import { BoxGeometry, type BufferGeometry, ExtrudeGeometry, Path, PlaneGeometry, Shape } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Box, ObjectType, Size } from '../layout/types.ts';
import { binPrint, cartonPrint, SCALE_PRINT, WOOD } from '../products/carton-art.ts';
import { BIN_LIP } from '../products/handling.ts';
import type { Panel } from '../products/print-layout.ts';
import { boxesGeometry } from './shapes.ts';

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
      return openCartonModel(size);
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
