import { type BufferGeometry, SphereGeometry } from 'three/webgpu';
import type { ObjectType, Position, Size } from '../layout/types.ts';
import { colourPanel } from '../products/colour-chart.ts';
import { PICKUP_PICTURES } from '../products/pickup-art.ts';
import { closedBag, flatBags, openBag } from './bag-models.ts';
import { bentRod, block, coloured, disc, fitted, joined, moulded, pictured, printedBox, rod, smoothBlock } from './model-parts.ts';

// The things on and around the packing tables, and where riders wait.
// Every model stands in the middle of the floor with its front towards higher y.

type Model = (type: ObjectType, detailed: boolean) => BufferGeometry;

export const BAG_MODELS: Record<string, Model> = {
  'paper-bag': ({ size }, detailed) => openBag(size, detailed),
  'packed-bag': ({ size }, detailed) => closedBag(size, detailed),
  'low-packed-bag': ({ size }, detailed) => closedBag(size, detailed),
  'bag-bundle': ({ size }, detailed) => flatBags(size, detailed),
};

export const PACKING_MODELS: Record<string, Model> = {
  'packing-table': ({ size }) => packingTableModel(size),
  'order-screen': ({ size }, detailed) => orderScreenModel(size, detailed),
  'label-printer': ({ size }, detailed) => printerModel(size, detailed),
  'pickup-screen': ({ size }) => televisionModel(size),
  'pickup-counter': ({ size }) => counterModel(size),
  bench: ({ size }, detailed) => benchModel(size, detailed),
  'delivery-bag': ({ size }, detailed) => deliveryBagModel(size, detailed),
  helmet: ({ size }, detailed) => helmetModel(size, detailed),
  'shop-sign': ({ size }) => shopSignModel(size),
};

/** A steel frame with a laminated top and a shelf near the floor. */
function packingTableModel({ width, depth, height }: Size): BufferGeometry {
  const [top, leg] = [0.028, 0.04];
  const under = height - top;
  const [side, end] = [width / 2 - leg / 2 - 0.02, depth / 2 - leg / 2 - 0.02];
  return joined([
    block({ width: width - 0.004, depth: depth - 0.004, height: top }, { up: under }, 'white'),
    // A band of darker laminate around the edge.
    ...[-1, 1].flatMap((sign) => [
      block({ width, depth: 0.002, height: top - 0.002 }, { y: (sign * (depth - 0.002)) / 2, up: under }, 'wood-edge'),
      block({ width: 0.002, depth: depth - 0.004, height: top - 0.002 }, { x: (sign * (width - 0.002)) / 2, up: under }, 'wood-edge'),
      block({ width: 2 * side - leg, depth: leg * 0.8, height: leg }, { y: sign * end, up: under - leg }, 'grey'),
      block({ width: leg * 0.8, depth: 2 * end - leg, height: leg }, { x: sign * side, up: under - leg }, 'grey'),
      ...[-1, 1].flatMap((other) => [
        block({ width: leg, depth: leg, height: under - 0.012 }, { x: sign * side, y: other * end, up: 0.012 }, 'grey'),
        block({ width: leg + 0.006, depth: leg + 0.006, height: 0.012 }, { x: sign * side, y: other * end }, 'rubber'),
      ]),
    ]),
    block({ width: 2 * side + leg * 0.5, depth: 2 * end + leg * 0.5, height: 0.02 }, { up: 0.2 }, 'steel'),
  ]);
}

/** A touch screen on a foot, leaning back towards the packer. */
function orderScreenModel(size: Size, detailed: boolean): BufferGeometry {
  const { width, depth, height } = size;
  const [lean, thick] = [0.24, 0.026];
  const tall = width * 0.625 + 0.022;
  const screen = joined([
    smoothBlock({ width, depth: thick, height: tall }, { y: -thick / 2 }, 'black', 0.006, detailed),
    pictured(width - 0.02, tall - 0.022, PICKUP_PICTURES['order-screen'].screen, { y: 0.0006, up: 0.011 }),
  ]).rotateX(-lean).translate(0, height - Math.cos(lean) * tall, depth * 0.28);
  return fitted(joined([
    screen,
    smoothBlock({ width: 0.2, depth, height: 0.012 }, {}, 'dark-grey', 0.005, detailed),
    rod({ x: 0, y: -depth * 0.12, up: 0.01 }, { x: 0, y: -depth * 0.02, up: height * 0.55 }, 0.016, 'dark-grey'),
  ]), size);
}

/** A desktop label printer with its lid closed. The next label sticks out of its front. */
function printerModel(size: Size, detailed: boolean): BufferGeometry {
  const { width, depth, height } = size;
  const [base, front] = [height * 0.42, depth / 2 - 0.022];
  return fitted(joined([
    smoothBlock({ width, depth: depth - 0.022, height: base }, { y: -0.011 }, 'black', 0.01, detailed),
    coloured(moulded([
      { at: -depth / 2 + 0.004, middle: base + height * 0.2, width: width * 0.94, thick: height * 0.4 },
      { at: -depth * 0.2, middle: base + height * 0.29, width: width * 0.96, thick: height * 0.58 },
      { at: depth * 0.12, middle: base + height * 0.27, width: width * 0.96, thick: height * 0.54 },
      { at: front - 0.012, middle: base + height * 0.12, width: width * 0.94, thick: height * 0.24 },
    ], 'y', { square: 5, detailed }), 'dark-grey'),
    // A window shows how many labels are left.
    block({ width: width * 0.42, depth: depth * 0.24, height: 0.003 }, { y: -depth * 0.06, up: height - 0.004 }, 'shadow'),
    block({ width: 0.112, depth: 0.012, height: 0.006 }, { y: front, up: base + 0.003 }, 'shadow'),
    block({ width: 0.1, depth: 0.034, height: 0.0006 }, { y: front + 0.0055, up: base + 0.005 }, 'white'),
    disc(0.009, 0.004, 'y', { x: width * 0.38, y: front, up: base * 0.6 }, 'green', 14),
  ]), size);
}

function televisionModel({ width, depth, height }: Size): BufferGeometry {
  const edge = 0.01;
  return joined([
    block({ width: width * 0.5, depth: depth - 0.026, height: height * 0.5 }, { y: -0.013, up: height * 0.25 }, 'black'),
    block({ width, depth: 0.026, height }, { y: depth / 2 - 0.0135 }, 'black'),
    pictured(width - 2 * edge, height - 2 * edge, PICKUP_PICTURES['pickup-screen'].screen, { y: depth / 2, up: edge }),
  ]);
}

/** Riders stand at the front of it, and staff behind it. There is a shelf for staff at the back. */
function counterModel({ width, depth, height }: Size): BufferGeometry {
  const [top, side] = [0.03, 0.02];
  const under = height - top;
  return joined([
    block({ width, depth, height: top }, { up: under }, 'white'),
    printedBox({ width: width - 0.04, depth: side, height: under - 0.08 }, { front: PICKUP_PICTURES['pickup-counter'].front }, colourPanel('navy')).translate(0, 0.08 + (under - 0.08) / 2, depth / 2 - 0.05),
    ...[-1, 1].map((x) => block({ width: side, depth: depth - 0.06, height: under }, { x: x * (width / 2 - 0.03) }, 'navy')),
    block({ width: width - 0.08, depth: 0.012, height: 0.08 }, { y: depth / 2 - 0.09 }, 'dark-grey'),
    block({ width: width - 0.08, depth: depth - 0.12, height: 0.018 }, { y: -0.03, up: 0.5 }, 'wood'),
  ]);
}

/** Three steel seats full of small holes, on one beam, as in stations and clinics. */
function benchModel(size: Size, detailed: boolean): BufferGeometry {
  const { width, depth, height } = size;
  const [seat, count] = [0.42, 3];
  const wide = (width - 0.08) / count;
  const sheet = 0.004;
  const shell = (x: number): BufferGeometry[] => {
    // From the front edge of the seat to the top of its back.
    const curve = [[depth / 2 - 0.015, seat - 0.03], [depth / 2 - 0.03, seat], [0.05, seat - 0.012], [-0.1, seat - 0.012], [-0.15, seat + 0.03], [-0.18, seat + 0.12], [-depth / 2 + 0.03, height]] as const;
    const holes = detailed ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : [];
    return curve.slice(1).map(([y, up], i) => {
      const [lastY, lastUp] = curve[i]!;
      const long = Math.hypot(y - lastY, up - lastUp);
      const rows = long > 0.1 ? Math.floor(long / 0.045) : 0;
      return joined([
        block({ width: wide - 0.03, depth: long + 0.002, height: sheet }, { up: -sheet / 2 }, 'steel'),
        ...holes.flatMap((column) => Array.from({ length: rows }, (_, row) => [1, -1].map((face) =>
          disc(0.009, 0.0004, 'up', { x: (column - 5) * wide * 0.09, y: ((row + 0.5) / rows - 0.5) * long, up: face * (sheet / 2 + 0.0003) }, 'dark-grey', 8))).flat()),
      ]).rotateX(-Math.atan2(up - lastUp, y - lastY)).translate(x, (up + lastUp) / 2, (y + lastY) / 2);
    });
  };
  const armrest = (x: number): BufferGeometry => bentRod([
    { x, y: -0.12, up: seat - 0.05 }, { x, y: -0.16, up: seat + 0.2 }, { x, y: depth / 2 - 0.06, up: seat + 0.2 }, { x, y: depth / 2 - 0.08, up: seat - 0.05 },
  ], 0.013, 0.05, 'chrome');
  return fitted(joined([
    ...[-1, 0, 1].flatMap((place) => shell(place * wide)),
    ...Array.from({ length: count + 1 }, (_, i) => armrest((i - count / 2) * wide)),
    block({ width: width - 0.04, depth: 0.06, height: 0.04 }, { y: -0.02, up: seat - 0.085 }, 'black'),
    ...[-1, 1].flatMap((x) => [
      block({ width: 0.04, depth: 0.05, height: seat - 0.1 }, { x: x * wide * 0.9, y: -0.02, up: 0.02 }, 'black'),
      block({ width: 0.05, depth: depth - 0.06, height: 0.025 }, { x: x * wide * 0.9, up: 0.01 }, 'black'),
      ...[-1, 1].map((y) => disc(0.02, 0.01, 'up', { x: x * wide * 0.9, y: y * (depth / 2 - 0.05), up: 0.005 }, 'rubber', 12)),
    ]),
  ]), size);
}

/** A soft cube that keeps food cold, worn like a rucksack. Its straps are at the back. */
function deliveryBagModel(size: Size, detailed: boolean): BufferGeometry {
  const { width, depth, height } = size;
  const strap = 0.022;
  const [front, back] = [depth / 2, -depth / 2 + strap];
  const lid = height - 0.035;
  const band = (x: number): Position[] => [{ x, y: back, up: height * 0.86 }, { x, y: back - strap * 0.7, up: height * 0.7 }, { x, y: back - strap * 0.7, up: height * 0.3 }, { x, y: back, up: height * 0.16 }];
  return fitted(joined([
    smoothBlock({ width: width - 0.006, depth: front - back - 0.004, height: height - 0.002 }, { y: (front + back) / 2 }, 'navy', 0.022, detailed),
    pictured(width * 0.86, height * 0.8, PICKUP_PICTURES['delivery-bag'].front, { y: front - 0.0005, up: height * 0.06 }),
    // The zip runs around the lid.
    block({ width: width - 0.001, depth: front - back, height: 0.008 }, { y: (front + back) / 2, up: lid - 0.004 }, 'black'),
    bentRod([{ x: -0.07, y: 0, up: height - 0.012 }, { x: -0.06, y: 0, up: height - 0.004 }, { x: 0.06, y: 0, up: height - 0.004 }, { x: 0.07, y: 0, up: height - 0.012 }], 0.004, 0.004, 'black'),
    ...[-1, 1].map((x) => bentRod(band(x * width * 0.22), 0.008, 0.02, 'black')),
  ]), size);
}

/** An open-face helmet with a clear visor pushed down. */
function helmetModel(size: Size, detailed: boolean): BufferGeometry {
  const [around, down] = detailed ? [32, 18] : [14, 8];
  const { width, depth, height } = size;
  // Angles run from the left, over the front. The opening for the face is where the shell is cut away.
  const part = (radius: number, from: number, to: number, top: number, bottom: number): BufferGeometry =>
    new SphereGeometry(radius, around, down, from * Math.PI, (to - from) * Math.PI, top * Math.PI, (bottom - top) * Math.PI);
  const shaped = (model: BufferGeometry): BufferGeometry => model.scale(width / 0.25, height / 0.232, depth / 0.29).translate(0, height * 0.46, 0);
  return fitted(joined([
    coloured(shaped(part(0.125, 0, 2, 0, 0.36).scale(1, 1, 1.12)), 'red'),
    coloured(shaped(part(0.125, 0.82, 2.18, 0.36, 0.8).scale(1, 1, 1.12)), 'red'),
    coloured(shaped(part(0.118, 0, 2, 0.2, 0.79).scale(1, 1, 1.12)), 'black'),
    coloured(shaped(part(0.1275, 0.16, 0.84, 0.33, 0.66).scale(1, 1, 1.12)), 'shadow'),
    ...[-1, 1].map((x) => disc(0.016, 0.01, 'x', { x: x * width * 0.49, y: 0.01, up: height * 0.62 }, 'chrome', 16)),
    block({ width: width * 0.36, depth: 0.004, height: 0.018 }, { y: -depth * 0.45, up: height * 0.42 }, 'white'),
  ]), size);
}

/** A long steel box with a printed front, above the door. */
function shopSignModel({ width, depth, height }: Size): BufferGeometry {
  const { left, right } = PICKUP_PICTURES['shop-sign'];
  return joined([
    block({ width, depth: depth - 0.002, height }, { y: -0.001 }, 'navy'),
    ...([[left, -1], [right, 1]] as const).map(([panel, side]) => pictured(width / 2, height, panel, { x: (side * width) / 4, y: depth / 2 })),
  ]);
}
