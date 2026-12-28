import { type BufferGeometry, BoxGeometry, CylinderGeometry, ExtrudeGeometry, Shape, SphereGeometry, Vector3 } from 'three/webgpu';
import type { Box, ObjectType, Position, Size } from '../layout/types.ts';
import { cartonPrint } from '../products/carton-art.ts';
import { type Colour, colourPanel } from '../products/colour-chart.ts';
import { PICTURES } from '../products/notice-art.ts';
import { seededRandom } from '../random.ts';
import {
  bentRod, block, castor, coloured, disc, fitted, joined, onPanel, pictured, printedBox, rod, smoothBlock, tied, turnedShape,
} from './model-parts.ts';

// The things in the back rooms: receiving, returns and the staff room.
// Every model stands in the middle of the floor with its front towards higher y.

type Model = (type: ObjectType, detailed: boolean) => BufferGeometry;

export const ROOM_MODELS: Record<string, Model> = {
  'platform-trolley': ({ size, inside }, detailed) => trolleyModel(size, inside!, detailed),
  'crate-dolly': ({ size }) => dollyModel(size),
  'pallet-truck': ({ size }, detailed) => palletTruckModel(size, detailed),
  'dock-step': ({ size }) => stepModel(size),
  laptop: ({ size }) => laptopModel(size),
  'handheld-scanner': ({ size }, detailed) => handheldModel(size, detailed),
  clipboard: ({ size }) => clipboardModel(size),
  'tape-gun': ({ size }, detailed) => tapeGunModel(size, detailed),
  'crushed-carton': ({ size }, detailed) => crushedCartonModel(size, detailed),
  'flat-cartons': ({ size }) => flatCartonsModel(size),
  'waste-bin': ({ size }, detailed) => wasteBinModel(size, detailed),
  'locker-column': ({ size }) => lockersModel(size),
  'office-desk': ({ size }) => deskModel(size),
  'office-chair': ({ size }, detailed) => chairModel(size, detailed),
  monitor: ({ size }, detailed) => monitorModel(size, detailed),
  keyboard: ({ size }) => slab(size, 'rubber', PICTURES.keyboard.keys, 'top'),
  'water-dispenser': ({ size }, detailed) => dispenserModel(size, detailed),
  'wall-sign': ({ size }) => slab(size, 'white', PICTURES['wall-sign'].front, 'front'),
  'notice-board': ({ size }) => framedModel(size, PICTURES['notice-board'].front, 'steel', 0.022),
  'cctv-screen': ({ size }) => framedModel(size, PICTURES['cctv-screen'].screen, 'black', 0.012),
  'wall-clock': ({ size }) => clockModel(size),
  'first-aid-box': ({ size }) => firstAidModel(size),
  'fire-extinguisher': ({ size }) => extinguisherModel(size),
  'punch-machine': ({ size }, detailed) => punchModel(size, detailed),
  'uniform-rail': ({ size }, detailed) => uniformsModel(size, detailed),
};

/** A folding trolley with a rubber edge all round, four swivel wheels and a handle at the back. */
function trolleyModel({ width, depth, height }: Size, { up: top }: Box, detailed: boolean): BufferGeometry {
  const edge = { high: 0.036, thick: 0.02 };
  const under = top - edge.high;
  const [side, back, tube] = [width / 2 - 0.045, -depth / 2 + 0.026, 0.014];
  const frame = (up: number): Position[] => [
    { x: -side, y: back, up }, { x: -side, y: back, up: height - tube }, { x: side, y: back, up: height - tube }, { x: side, y: back, up },
  ];
  const deck: Size = { width: width - 2 * edge.thick, depth: depth - 2 * edge.thick, height: edge.high };
  return joined([
    block(deck, { up: under }, 'dark-grey'),
    ...[-1, 1].flatMap((end) => [
      block({ width, depth: edge.thick, height: edge.high }, { y: (end * (depth - edge.thick)) / 2, up: under }, 'blue'),
      block({ width: edge.thick, depth: deck.depth, height: edge.high }, { x: (end * (width - edge.thick)) / 2, up: under }, 'blue'),
    ]),
    // Ridges in the rubber mat keep parcels from sliding.
    ...(detailed
      ? Array.from({ length: 9 }, (_, i) => block({ width: 0.012, depth: deck.depth - 0.02, height: 0.0008 }, { x: ((i - 4) * deck.width) / 9.5, up: top - 0.0004 }, 'rubber'))
      : []),
    ...[-1, 1].flatMap((x) => [-1, 1].flatMap((y) => castor(0.0625, 0.034, under, { x: x * (width / 2 - 0.09), y: y * (depth / 2 - 0.13) }))),
    bentRod(frame(top - 0.01), tube, 0.09, 'chrome'),
    rod({ x: -side, y: back, up: height * 0.62 }, { x: side, y: back, up: height * 0.62 }, tube * 0.75, 'chrome'),
    // The red pedal and hinges that fold the handle down.
    ...[-1, 1].map((x) => block({ width: 0.05, depth: 0.05, height: 0.05 }, { x: x * side, y: back, up: top }, 'black')),
    block({ width: 0.16, depth: 0.02, height: 0.012 }, { y: back, up: top + 0.02 }, 'red'),
  ]);
}

/** A plastic frame on wheels, exactly as large as a crate. */
function dollyModel({ width, depth, height }: Size): BufferGeometry {
  const [rim, wide] = [0.035, 0.05];
  const under = height - rim;
  return joined([
    ...[-1, 1].flatMap((end) => [
      block({ width, depth: wide, height: rim }, { y: (end * (depth - wide)) / 2, up: under }, 'red'),
      block({ width: wide, depth: depth - 2 * wide, height: rim }, { x: (end * (width - wide)) / 2, up: under }, 'red'),
      ...castor(0.05, 0.03, under, { x: end * (width / 2 - 0.05), y: -depth / 2 + 0.08 }),
      ...castor(0.05, 0.03, under, { x: end * (width / 2 - 0.05), y: depth / 2 - 0.08 }),
    ]),
    ...[-1, 0, 1].map((y) => block({ width: width - 2 * wide, depth: 0.04, height: rim * 0.7 }, { y: y * depth * 0.22, up: under }, 'red')),
  ]);
}

/** A hand pallet truck, parked with its handle up. Its forks point to the front. */
function palletTruckModel({ width, depth, height }: Size, detailed: boolean): BufferGeometry {
  const fork = { wide: 0.16, long: 1.15, up: 0.035, high: 0.05 };
  const [ahead, behind] = [depth / 2, -depth / 2];
  const [heel, side] = [ahead - fork.long, (width - fork.wide) / 2];
  const wheel = 0.09;
  const axle = behind + wheel;
  const loop = { low: height - 0.26, half: 0.15, tube: 0.016 };
  return joined([
    ...[-1, 1].flatMap((x) => [
      block({ width: fork.wide, depth: fork.long - 0.08, height: fork.high }, { x: x * side, y: heel + (fork.long - 0.08) / 2, up: fork.up }, 'yellow'),
      // The tips are narrower, to find their way into a pallet.
      block({ width: fork.wide * 0.72, depth: 0.08, height: fork.high * 0.7 }, { x: x * side, y: ahead - 0.04, up: fork.up }, 'yellow'),
      disc(0.036, 0.07, 'x', { x: x * side, y: ahead - 0.17, up: 0.036 }, 'cream'),
      disc(wheel, 0.05, 'x', { x: x * 0.075, y: axle, up: wheel }, 'rubber'),
      disc(wheel * 0.5, 0.054, 'x', { x: x * 0.075, y: axle, up: wheel }, 'grey'),
    ]),
    block({ width, depth: 0.05, height: 0.2 }, { y: heel + 0.02, up: fork.up }, 'yellow'),
    block({ width: 0.3, depth: heel - axle, height: 0.03 }, { y: (heel + axle) / 2, up: 0.2 }, 'yellow'),
    // The pump, its piston and the pedal.
    rod({ x: 0, y: axle, up: 0.1 }, { x: 0, y: axle, up: 0.36 }, 0.045, 'red'),
    rod({ x: 0, y: axle, up: 0.36 }, { x: 0, y: axle, up: 0.47 }, 0.022, 'chrome'),
    block({ width: 0.12, depth: 0.09, height: 0.05 }, { y: axle, up: 0.45 }, 'red'),
    block({ width: 0.05, depth: 0.05, height: 0.012 }, { x: 0.13, y: axle, up: 0.3 }, 'black'),
    rod({ x: 0, y: axle, up: 0.48 }, { x: 0, y: behind + 0.03, up: loop.low }, 0.019, 'red'),
    bentRod([
      { x: 0, y: behind + 0.03, up: loop.low }, { x: -loop.half, y: behind + 0.025, up: loop.low + 0.06 }, { x: -loop.half, y: behind + 0.018, up: height - loop.tube },
      { x: loop.half, y: behind + 0.018, up: height - loop.tube }, { x: loop.half, y: behind + 0.025, up: loop.low + 0.06 }, { x: 0, y: behind + 0.03, up: loop.low },
    ], loop.tube, 0.05, 'black'),
    ...(detailed ? [rod({ x: 0, y: behind + 0.02, up: loop.low }, { x: 0.05, y: behind + 0.018, up: height - 0.05 }, 0.006, 'chrome')] : []),
  ]);
}

/** Two steel steps up to the floor of a truck, with yellow edges. People climb from the front. */
function stepModel({ width, depth, height }: Size): BufferGeometry {
  const [sheet, leg] = [0.03, 0.035];
  const tread = (up: number, y: number): BufferGeometry[] => [
    block({ width, depth: depth / 2 - 0.025, height: sheet }, { y: y - 0.0125, up: up - sheet }, 'dark-grey'),
    block({ width, depth: 0.025, height: sheet }, { y: y + depth / 4 - 0.0125, up: up - sheet }, 'yellow'),
  ];
  const post = (x: number, y: number, top: number): BufferGeometry =>
    block({ width: leg, depth: leg, height: top - sheet }, { x: x * (width / 2 - leg / 2), y }, 'grey');
  return joined([
    ...tread(height / 2, depth / 4),
    ...tread(height, -depth / 4),
    ...[-1, 1].flatMap((x) => [
      post(x, (depth - leg) / 2, height / 2),
      post(x, -leg / 2, height),
      post(x, -(depth - leg) / 2, height),
      block({ width: leg * 0.6, depth: depth - 2 * leg, height: 0.025 }, { x: x * (width / 2 - leg / 2), up: 0.07 }, 'grey'),
    ]),
  ]);
}

/** A thin thing with a picture on one side. */
function slab(size: Size, colour: Colour, picture: Parameters<typeof pictured>[2], on: 'front' | 'top'): BufferGeometry {
  return printedBox(size, { [on]: picture }, colourPanel(colour)).translate(0, size.height / 2, 0);
}

/** A picture in a frame, for on the wall. */
function framedModel({ width, depth, height }: Size, picture: Parameters<typeof pictured>[2], colour: Colour, edge: number): BufferGeometry {
  const front = depth / 2;
  const inner = height - 2 * edge;
  return joined([
    block({ width: width - edge, depth: depth - 0.006, height: height - edge }, { y: -0.003, up: edge / 2 }, colour),
    pictured(width - 2 * edge, inner, picture, { y: front - 0.0055, up: edge }),
    ...[0, height - edge].map((up) => block({ width, depth, height: edge }, { up }, colour)),
    ...[-1, 1].map((x) => block({ width: edge, depth, height: inner }, { x: (x * (width - edge)) / 2, up: edge }, colour)),
  ]);
}

function laptopModel({ width, depth, height }: Size): BufferGeometry {
  const { screen, keys } = PICTURES.laptop;
  const [base, lid, lean] = [0.018, 0.007, 0.2];
  const tall = (height - base) / Math.cos(lean);
  const hinge = -depth / 2 + Math.sin(lean) * tall;
  const cover = coloured(new BoxGeometry(width, tall, lid), 'dark-grey').translate(0, tall / 2, -lid / 2 - 0.0005).rotateX(-lean).translate(0, base, hinge);
  return fitted(joined([
    block({ width, depth: depth / 2 - hinge, height: base }, { y: (depth / 2 + hinge) / 2 }, 'grey'),
    printedBox({ width: width * 0.86, depth: depth * 0.42, height: 0.0008 }, { top: keys }, colourPanel('black')).translate(0, base, hinge + depth * 0.27),
    block({ width: width * 0.3, depth: depth * 0.24, height: 0.0008 }, { y: depth * 0.34, up: base }, 'steel'),
    cover,
    pictured(width * 0.94, tall * 0.88, screen, { y: hinge, up: base + tall * 0.06 }, lean),
  ]), { width, depth, height });
}

/** A phone-like computer with a scanner in its top edge, lying on its back. */
function handheldModel({ width, depth, height }: Size, detailed: boolean): BufferGeometry {
  const { screen } = PICTURES['handheld-scanner'];
  const glass = { width: width * 0.86, depth: depth * 0.78 };
  return joined([
    smoothBlock({ width, depth, height: height - 0.0006 }, {}, 'black', 0.006, detailed),
    printedBox({ ...glass, height: 0.0006 }, { top: screen }, colourPanel('black')).translate(0, height - 0.0003, depth * 0.02),
    block({ width: width * 0.6, depth: 0.004, height: height * 0.4 }, { y: -depth / 2 + 0.0021, up: height * 0.3 }, 'red'),
    ...[-1, 1].map((x) => block({ width: 0.002, depth: depth * 0.2, height: height * 0.35 }, { x: x * (width / 2 - 0.0011), y: -depth * 0.1, up: height * 0.3 }, 'yellow')),
  ]);
}

function clipboardModel({ width, depth, height }: Size): BufferGeometry {
  const board = 0.004;
  const paper = { width: 0.21, depth: 0.297 };
  const clip = -depth / 2 + 0.025;
  return joined([
    block({ width, depth, height: board }, {}, 'wood'),
    printedBox({ ...paper, height: 0.001 }, { top: PICTURES.clipboard.form }, colourPanel('white')).translate(0, board + 0.0005, depth / 2 - paper.depth / 2 - 0.004),
    block({ width: width * 0.5, depth: 0.035, height: 0.005 }, { y: clip, up: board + 0.001 }, 'chrome'),
    rod({ x: -width * 0.2, y: clip, up: height - 0.004 }, { x: width * 0.2, y: clip, up: height - 0.004 }, 0.004, 'chrome'),
  ]);
}

/** A roll of brown tape in a holder with a handle, lying on its side. */
function tapeGunModel(size: Size, detailed: boolean): BufferGeometry {
  const { depth } = size;
  const roll = 0.05;
  const [middle, sides] = [-depth / 2 + roll, detailed ? 28 : 14];
  return fitted(joined([
    disc(roll, 0.048, 'x', { y: middle, up: roll + 0.004 }, 'tape', sides),
    disc(roll * 0.74, 0.05, 'x', { y: middle, up: roll + 0.004 }, 'red', sides),
    ...[-1, 1].map((x) => block({ width: 0.004, depth: 0.12, height: 0.03 }, { x: x * 0.027, y: middle + 0.05, up: roll - 0.01 }, 'red')),
    block({ width: 0.058, depth: 0.012, height: 0.03 }, { y: middle + 0.108, up: roll - 0.01 }, 'red'),
    disc(0.012, 0.052, 'x', { y: middle + 0.104, up: roll + 0.03 }, 'black', 12),
    rod({ x: 0, y: middle + 0.06, up: roll }, { x: 0, y: middle + 0.13, up: 0.014 }, 0.014, 'black'),
  ]), size);
}

/** A carton that something heavy fell on: one corner is pushed in, and the top sags. */
function crushedCartonModel(size: Size, detailed: boolean): BufferGeometry {
  const { front, side, top, plain } = cartonPrint(size);
  const steps = detailed ? 12 : 5;
  const box = new BoxGeometry(size.width, size.height, size.depth, steps, steps, steps);
  const faces = [side, side, top, plain, front, front];
  const { position, uv } = box.attributes;
  const corners = (steps + 1) ** 2;
  for (let i = 0; i < position!.count; i++) uv!.setXY(i, ...onPanel(faces[Math.floor(i / corners)]!, uv!.getX(i), 1 - uv!.getY(i)));

  const at = new Vector3();
  const worst = new Vector3(0.5, 0.5, 0.5);
  for (let i = 0; i < position!.count; i++) {
    at.fromBufferAttribute(position as never, i);
    const place = new Vector3(at.x / size.width, at.y / size.height, at.z / size.depth);
    const dent = Math.max(0, 1 - place.distanceTo(worst) / 0.75) ** 1.4;
    const [high, middle] = [place.y + 0.5, (1 - 4 * place.x ** 2) * (1 - 4 * place.z ** 2)];
    // Folds in the cardboard. They depend only on the place, so that the sides stay joined.
    const fold = 0.006 * high * Math.sin(place.x * 23 + place.y * 9) * Math.cos(place.z * 19 - place.y * 14);
    at.x += -0.05 * dent * size.width / 0.45 + fold + 0.012 * Math.sin(high * Math.PI) * Math.sign(place.x) * (1 - 4 * place.z ** 2);
    at.y -= 0.11 * dent + 0.03 * high * middle;
    at.z += -0.05 * dent + fold;
    position!.setXYZ(i, at.x, at.y, at.z);
  }
  const model = box.toNonIndexed();
  model.computeVertexNormals();
  return fitted(model, size);
}

/** Cartons that were cut open and folded flat, tied together and leaning against the wall behind them. */
function flatCartonsModel(size: Size): BufferGeometry {
  const { width, depth, height } = size;
  const random = seededRandom('flat cartons');
  const [count, thick] = [11, 0.009];
  const lean = Math.atan((depth - count * thick) / height);
  const sheets = Array.from({ length: count }, (_, i) => {
    const [wide, tall] = [width * (0.82 + 0.16 * random()), height * (0.84 + 0.14 * random())];
    const { board } = PICTURES['flat-cartons'];
    return printedBox({ width: wide, depth: thick * 0.8, height: tall }, { front: board, back: board }, colourPanel(i % 3 ? 'kraft' : 'kraft-dark'))
      .translate((random() - 0.5) * (width - wide), tall / 2, (i - (count - 1) / 2) * thick);
  });
  // The loops are drawn lying down, and then stood up around the bundle.
  const strings = [-0.24, 0.27].map((x) => joined(tied(count * thick + 0.008, height * 0.93, 0)).rotateY(Math.PI / 2).translate(x * width, 0, 0));
  return fitted(joined([...sheets, ...strings]).rotateX(-lean), size);
}

/** A bin on two wheels with a lid, narrower at the bottom. */
function wasteBinModel(size: Size, detailed: boolean): BufferGeometry {
  const { width, depth, height } = size;
  const { label, body } = PICTURES['waste-bin'];
  const [rim, foot, wheel] = [height - 0.09, 0.05, 0.1];
  const tub = printedBox({ width: width - 0.02, depth: depth - 0.07, height: rim - foot }, {}, body);
  const { position } = tub.attributes;
  for (let i = 0; i < position!.count; i++) {
    if (position!.getY(i) < 0) position!.setXYZ(i, position!.getX(i) * 0.8, position!.getY(i), position!.getZ(i) * 0.78 + 0.01);
  }
  tub.computeVertexNormals();
  tub.translate(0, (rim + foot) / 2, 0.02);
  const slope = Math.atan(((depth - 0.07) / 2) * 0.22 / (rim - foot));
  const lid = new ExtrudeGeometry(
    new Shape().moveTo(-depth / 2 + 0.02, rim + 0.012).lineTo(depth / 2, rim + 0.012).lineTo(depth / 2, rim + 0.035).quadraticCurveTo(0.06, height, -depth / 2 + 0.06, height).lineTo(-depth / 2 + 0.02, height - 0.03),
    { depth: width, bevelEnabled: false, curveSegments: detailed ? 10 : 3 },
  ).rotateY(-Math.PI / 2).translate(width / 2, 0, 0);
  const { uv } = lid.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, ...onPanel(body, 0.5, 0.5));
  return fitted(joined([
    tub,
    lid,
    printedBox({ width, depth: depth - 0.045, height: 0.03 }, {}, body).translate(0, rim, 0.02),
    pictured(width * 0.6, width * 0.6, label, { y: depth / 2 - 0.022, up: height * 0.42 }, -slope),
    ...[-1, 1].map((x) => disc(wheel, 0.05, 'x', { x: x * (width / 2 - 0.045), y: -depth / 2 + wheel, up: wheel }, 'rubber')),
    rod({ x: -width / 2 + 0.05, y: -depth / 2 + wheel, up: wheel }, { x: width / 2 - 0.05, y: -depth / 2 + wheel, up: wheel }, 0.012, 'steel'),
    rod({ x: -width * 0.36, y: -depth / 2 + 0.015, up: rim - 0.01 }, { x: width * 0.36, y: -depth / 2 + 0.015, up: rim - 0.01 }, 0.014, 'black'),
    ...[-1, 1].map((x) => block({ width: 0.03, depth: 0.06, height: 0.035 }, { x: x * width * 0.33, y: -depth / 2 + 0.035, up: rim - 0.03 }, 'black')),
  ]), size);
}

/** Six small steel lockers above each other, each with slots for air and a padlock. */
function lockersModel({ width, depth, height }: Size): BufferGeometry {
  const [doors, foot, gap, sheet] = [6, 0.08, 0.006, 0.012];
  const tall = (height - foot) / doors;
  const face = depth / 2 - sheet;
  return joined([
    block({ width, depth: depth - sheet, height: height - foot }, { y: -sheet / 2, up: foot }, 'locker'),
    ...[-1, 1].flatMap((x) => [-1, 1].map((y) => block({ width: 0.035, depth: 0.035, height: foot }, { x: x * (width / 2 - 0.018), y: y * (depth / 2 - 0.03) }, 'black'))),
    ...Array.from({ length: doors }, (_, i) => foot + i * tall).flatMap((up, i) => [
      block({ width: width - 2 * gap, depth: sheet, height: tall - gap }, { y: face + sheet / 2 - 0.004, up: up + gap / 2 }, 'locker-door'),
      ...[0.74, 0.8, 0.86].map((share) => block({ width: width * 0.42, depth: 0.002, height: 0.005 }, { y: depth / 2 - 0.0035, up: up + tall * share }, 'shadow')),
      block({ width: 0.02, depth: 0.004, height: 0.055 }, { x: width * 0.36, y: depth / 2 - 0.002, up: up + tall * 0.4 }, 'chrome'),
      // Not every locker is in use.
      ...(i % 5 === 3 ? [] : [block({ width: 0.03, depth: 0.004, height: 0.026 }, { x: width * 0.36, y: depth / 2 - 0.002, up: up + tall * 0.27 }, 'brass')]),
      block({ width: 0.07, depth: 0.0015, height: 0.022 }, { x: -width * 0.28, y: depth / 2 - 0.0035, up: up + tall * 0.56 }, 'white'),
    ]),
  ]);
}

/** A desk of laminated board, with three drawers on the right of whoever sits at its front. */
function deskModel({ width, depth, height }: Size): BufferGeometry {
  const [top, side, drawers] = [0.025, 0.018, 0.4];
  const under = height - top;
  const right = -width / 2 + side + drawers / 2 + 0.01;
  return joined([
    block({ width, depth, height: top - 0.004 }, { up: under + 0.004 }, 'wood'),
    block({ width, depth: depth - 0.002, height: 0.004 }, { up: under }, 'wood-edge'),
    ...[-1, 1].map((x) => block({ width: side, depth: depth - 0.04, height: under }, { x: x * (width / 2 - side / 2 - 0.01) }, 'wood')),
    block({ width: width - 2 * side - 0.02, depth: 0.016, height: under * 0.6 }, { y: -depth / 2 + 0.06, up: under * 0.4 }, 'wood'),
    block({ width: drawers, depth: depth - 0.08, height: under * 0.82 }, { x: right, up: under * 0.18 }, 'wood-edge'),
    ...[0, 1, 2].flatMap((i) => {
      const tall = (under * 0.82) / 3;
      const up = under * 0.18 + i * tall;
      return [
        block({ width: drawers - 0.012, depth: 0.014, height: tall - 0.008 }, { x: right, y: depth / 2 - 0.036, up: up + 0.004 }, 'wood'),
        block({ width: 0.11, depth: 0.014, height: 0.01 }, { x: right, y: depth / 2 - 0.024, up: up + tall * 0.7 }, 'chrome'),
      ];
    }),
  ]);
}

/** A swivel chair on five wheels, with a mesh back. Whoever sits in it looks to the front. */
function chairModel(size: Size, detailed: boolean): BufferGeometry {
  const { width, height } = size;
  const [seat, reach] = [height * 0.47, width / 2 - 0.03];
  const around = (i: number): number => (i / 5) * 2 * Math.PI + Math.PI / 2;
  const arm = (x: number): Position[] => [
    { x: x * 0.21, y: 0.06, up: seat - 0.02 }, { x: x * 0.285, y: 0.06, up: seat }, { x: x * 0.285, y: 0.06, up: seat + 0.2 }, { x: x * 0.285, y: -0.14, up: seat + 0.2 },
  ];
  return fitted(joined([
    ...[0, 1, 2, 3, 4].flatMap((i) => {
      const [x, y] = [Math.cos(around(i)) * reach, Math.sin(around(i)) * reach];
      return [
        rod({ x: 0, y: 0, up: 0.1 }, { x, y, up: 0.07 }, 0.017, 'black'),
        disc(0.026, 0.042, 'x', { x, y, up: 0.026 }, 'rubber', 14),
        rod({ x, y, up: 0.04 }, { x, y, up: 0.075 }, 0.008, 'black'),
      ];
    }),
    rod({ x: 0, y: 0, up: 0.08 }, { x: 0, y: 0, up: seat * 0.62 }, 0.028, 'black'),
    rod({ x: 0, y: 0, up: seat * 0.6 }, { x: 0, y: 0, up: seat - 0.05 }, 0.016, 'chrome'),
    block({ width: 0.18, depth: 0.2, height: 0.03 }, { up: seat - 0.06 }, 'black'),
    smoothBlock({ width: 0.46, depth: 0.46, height: 0.07 }, { y: 0.02, up: seat - 0.035 }, 'dark-grey', 0.03, detailed),
    ...[-1, 1].flatMap((x) => [
      bentRod(arm(x), 0.012, 0.04, 'black'),
      smoothBlock({ width: 0.05, depth: 0.24, height: 0.022 }, { x: x * 0.285, y: -0.04, up: seat + 0.205 }, 'black', 0.01, detailed),
    ]),
    // The back leans a little.
    joined([
      smoothBlock({ width: 0.42, depth: 0.03, height: height - seat - 0.08 }, { up: 0.08 }, 'dark-grey', 0.014, detailed),
      block({ width: 0.05, depth: 0.02, height: 0.25 }, { y: -0.025, up: -0.06 }, 'black'),
      block({ width: 0.3, depth: 0.012, height: 0.05 }, { y: 0.014, up: 0.17 }, 'black'),
    ]).rotateX(-0.14).translate(0, seat, -0.21),
  ]), size);
}

/** A computer screen on a stand. */
function monitorModel({ width, depth, height }: Size, detailed: boolean): BufferGeometry {
  const tall = width * 0.5625 + 0.012;
  const up = height - tall;
  return joined([
    smoothBlock({ width: 0.24, depth, height: 0.012 }, {}, 'black', 0.005, detailed),
    block({ width: 0.05, depth: 0.03, height: height * 0.6 }, { y: -0.025, up: 0.01 }, 'black'),
    block({ width, depth: 0.03, height: tall }, { up }, 'black'),
    pictured(width - 0.014, tall - 0.02, PICTURES.monitor.screen, { y: 0.0156, up: up + 0.013 }),
  ]);
}

/** Cold and normal drinking water, from a 20 litre jar that stands upside down on top. */
function dispenserModel({ width, depth, height }: Size, detailed: boolean): BufferGeometry {
  const [body, jar] = [0.93, 0.135];
  const face = depth / 2;
  const sides = detailed ? 32 : 14;
  const niche = { up: 0.6, high: 0.2 };
  return joined([
    smoothBlock({ width, depth: depth - 0.04, height: niche.up }, { y: -0.02 }, 'white', 0.012, detailed),
    smoothBlock({ width, depth: depth - 0.04, height: body - niche.up - niche.high }, { y: -0.02, up: niche.up + niche.high }, 'white', 0.012, detailed),
    block({ width: width - 0.01, depth: depth - 0.14, height: niche.high }, { y: -0.065, up: niche.up }, 'dark-grey'),
    ...[-1, 1].map((x) => block({ width: 0.02, depth: depth - 0.045, height: niche.high }, { x: x * (width / 2 - 0.01), y: -0.02, up: niche.up }, 'white')),
    // The tray that catches drops, and the taps: blue for cold, white for normal.
    block({ width: width * 0.8, depth: 0.1, height: 0.02 }, { y: face - 0.05, up: niche.up - 0.02 }, 'grey'),
    ...([[-1, 'blue'], [1, 'white']] as const).flatMap(([x, colour]) => [
      rod({ x: x * 0.06, y: face - 0.12, up: niche.up + 0.15 }, { x: x * 0.06, y: face - 0.06, up: niche.up + 0.15 }, 0.009, 'chrome'),
      rod({ x: x * 0.06, y: face - 0.06, up: niche.up + 0.1 }, { x: x * 0.06, y: face - 0.06, up: niche.up + 0.165 }, 0.01, colour),
      disc(0.008, 0.004, 'y', { x: x * 0.06, y: face - 0.039, up: body - 0.06 }, x < 0 ? 'green' : 'red', 10),
    ]),
    turnedShape([[0.028, body - 0.01], [0.032, body + 0.02], [jar * 0.8, body + 0.05], [jar, body + 0.08], [jar, body + 0.16], [jar * 0.95, body + 0.17], [jar * 0.95, body + 0.19], [jar, body + 0.2], [jar, height - 0.09]], 'water', sides),
    turnedShape([[jar, height - 0.09], [jar, height - 0.02], [jar * 0.9, height], [0, height]], 'deep-water', sides),
  ]);
}

function clockModel({ width, depth, height }: Size): BufferGeometry {
  const radius = width / 2;
  const face = new CylinderGeometry(radius * 0.93, radius * 0.93, 0.002, 40).rotateX(Math.PI / 2);
  const { position, uv } = face.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, ...onPanel(PICTURES['wall-clock'].face, position!.getX(i) / width + 0.5, 0.5 - position!.getY(i) / width));
  const back = depth - 0.008;
  return fitted(joined([
    disc(radius, back, 'y', { y: -0.004 }, 'black', 40),
    face.translate(0, 0, depth / 2 - 0.007),
    // The rim stands a little higher than the face.
    turnedShape([[radius * 0.93, back / 2], [radius * 0.95, depth / 2], [radius * 0.98, depth / 2], [radius, back / 2 - 0.004]], 'black', 40).rotateX(Math.PI / 2),
  ]).translate(0, radius, 0), { width, depth, height });
}

function firstAidModel(size: Size): BufferGeometry {
  const { width, depth, height } = size;
  return joined([
    printedBox({ width, depth: depth - 0.004, height: height - 0.02 }, { front: PICTURES['first-aid-box'].front }, colourPanel('white')).translate(0, (height - 0.02) / 2, -0.002),
    block({ width: 0.12, depth: 0.02, height: 0.02 }, { up: height - 0.02 }, 'steel'),
    block({ width: 0.012, depth: 0.004, height: 0.04 }, { x: width * 0.46, y: depth / 2 - 0.002, up: height * 0.42 }, 'chrome'),
  ]);
}

/** A powder extinguisher on its hook. The label faces the room. */
function extinguisherModel(size: Size): BufferGeometry {
  const { width, height } = size;
  const radius = width / 2 - 0.008;
  const label = new CylinderGeometry(radius + 0.0006, radius + 0.0006, 0.17, 20, 1, true, -Math.PI / 3, (2 * Math.PI) / 3).translate(0, height * 0.42, 0);
  const { uv } = label.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, ...onPanel(PICTURES['fire-extinguisher'].label, uv!.getX(i), 1 - uv!.getY(i)));
  return fitted(joined([
    turnedShape([[0, 0], [radius * 0.94, 0], [radius, 0.02], [radius, height * 0.68], [radius * 0.85, height * 0.76], [radius * 0.35, height * 0.82], [0, height * 0.82]], 'red', 28),
    label,
    rod({ x: 0, y: 0, up: height * 0.8 }, { x: 0, y: 0, up: height * 0.9 }, 0.02, 'brass'),
    block({ width: 0.024, depth: 0.12, height: 0.012 }, { y: 0.03, up: height * 0.9 }, 'chrome'),
    joined([block({ width: 0.024, depth: 0.13, height: 0.01 }, { y: 0.045 }, 'black')]).rotateX(-0.2).translate(0, height * 0.95, 0),
    disc(0.014, 0.012, 'x', { x: 0.026, up: height * 0.86 }, 'white', 14),
    bentRod([{ x: 0, y: 0.02, up: height * 0.87 }, { x: -radius - 0.006, y: 0.03, up: height * 0.87 }, { x: -radius - 0.006, y: 0.03, up: height * 0.3 }], 0.008, 0.05, 'black'),
    // The hook on the wall behind it.
    block({ width: 0.05, depth: 0.006, height: 0.12 }, { y: -radius - 0.022, up: height * 0.74 }, 'steel'),
    block({ width: 0.02, depth: radius + 0.02, height: 0.008 }, { y: -radius / 2 - 0.01, up: height * 0.86 }, 'steel'),
  ]), size);
}

/** The machine that staff put a finger on when they come and go. */
function punchModel({ width, depth, height }: Size, detailed: boolean): BufferGeometry {
  return joined([
    smoothBlock({ width, depth: depth - 0.002, height }, { y: -0.001 }, 'black', 0.008, detailed),
    pictured(width * 0.94, height * 0.92, PICTURES['punch-machine'].panel, { y: depth / 2, up: height * 0.04 }),
  ]);
}

/** Work shirts on a rail with hooks. */
function uniformsModel(size: Size, detailed: boolean): BufferGeometry {
  const { width, depth, height } = size;
  const back = -depth / 2;
  const rail = height - 0.05;
  const shirt = (x: number, tip: number, colour: Colour): BufferGeometry[] => {
    const [chest, sleeve, long] = [0.17, 0.27, 0.66];
    const outline = new Shape()
      .moveTo(-0.07, 0).quadraticCurveTo(0, -0.07, 0.07, 0).lineTo(chest, -0.035)
      .lineTo(sleeve * 0.92, -0.25).lineTo(chest * 0.94, -0.27).lineTo(chest * 0.9, -0.19)
      .quadraticCurveTo(chest * 0.86, -long * 0.6, chest * 0.98, -long).quadraticCurveTo(0, -long - 0.02, -chest * 0.98, -long)
      .quadraticCurveTo(-chest * 0.86, -long * 0.6, -chest * 0.9, -0.19).lineTo(-chest * 0.94, -0.27).lineTo(-sleeve * 0.92, -0.25).lineTo(-chest, -0.035);
    const cloth = new ExtrudeGeometry(outline, { depth: 0.035, bevelSize: 0.008, bevelThickness: 0.012, bevelSegments: detailed ? 2 : 1, curveSegments: detailed ? 8 : 3 });
    const middle = { x, y: back + depth * 0.5, up: rail - 0.07 };
    return [
      coloured(cloth, colour).translate(0, 0, -0.018).rotateY(tip).translate(middle.x, middle.up, middle.y),
      rod({ ...middle, up: middle.up - 0.03 }, { ...middle, up: rail + 0.002 }, 0.002, 'chrome'),
      rod({ x: x - 0.1, y: middle.y, up: middle.up - 0.02 }, { x: x + 0.1, y: middle.y, up: middle.up - 0.02 }, 0.005, 'chrome'),
    ];
  };
  return fitted(joined([
    block({ width, depth: 0.018, height: 0.07 }, { y: back + 0.009, up: height - 0.07 }, 'wood'),
    ...[-0.32, 0, 0.32].flatMap((share) => [
      rod({ x: share * width, y: back + 0.01, up: rail }, { x: share * width, y: back + depth * 0.62, up: rail }, 0.005, 'chrome'),
      coloured(new SphereGeometry(0.009, 10, 8), 'chrome').translate(share * width, rail, back + depth * 0.62),
    ]),
    ...shirt(-0.32 * width, 0.5, 'yellow'),
    ...shirt(0, 0.35, 'yellow'),
    ...shirt(0.32 * width, 0.55, 'navy'),
  ]), size);
}
