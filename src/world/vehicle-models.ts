import { type BufferGeometry, LatheGeometry, TorusGeometry, Vector2 } from 'three/webgpu';
import type { ObjectType, Position, Size } from '../layout/types.ts';
import type { Colour } from '../products/colour-chart.ts';
import { PICKUP_PICTURES } from '../products/pickup-art.ts';
import type { Panel } from '../products/print-layout.ts';
import { bentRod, block, coloured, disc, fitted, joined, moulded, painted, pictured, rod, type Section } from './model-parts.ts';

// The two-wheelers that riders come on. They stand upright on their centre stands, with their front towards higher y.
// Whoever sits on one has lower x on the right-hand side.

const RUBBER_WIDTH = 1.25;

export const VEHICLE_MODELS: Record<string, (type: ObjectType, detailed: boolean) => BufferGeometry> = {
  motorcycle: ({ size }, detailed) => motorcycleModel(size, detailed),
  scooter: ({ size }, detailed) => scooterModel(size, detailed),
};

interface Wheel {
  y: number;
  /** To the outside of the tyre. */
  radius: number;
  tyre: number;
}

/** A place on the left or right side, by how far it is from the middle. */
const at = (x: number, y: number, up: number): Position => ({ x, y, up });
const bothSides = <T>(make: (side: 1 | -1) => T[]): T[] => [...make(1), ...make(-1)];
const sections = (...list: [at: number, middle: number, width: number, thick: number][]): Section[] =>
  list.map(([place, middle, width, thick]) => ({ at: place, middle, width, thick }));

function wheelModel({ y, radius, tyre }: Wheel, spokes: number, detailed: boolean): BufferGeometry[] {
  const ring = (middle: number, thick: number, colour: Colour, wide: number): BufferGeometry =>
    coloured(new TorusGeometry(middle, thick, detailed ? 12 : 6, detailed ? 40 : 18), colour).scale(1, 1, wide).rotateY(Math.PI / 2).translate(0, radius, y);
  const rim = radius - tyre * 2;
  return [
    ring(radius - tyre, tyre, 'rubber', RUBBER_WIDTH),
    ring(rim, 0.012, 'dark-grey', 2.4),
    disc(rim * 0.36, 0.1, 'x', { y, up: radius }, 'grey', detailed ? 24 : 12),
    rod(at(-0.075, y, radius), at(0.075, y, radius), 0.014, 'chrome'),
    ...Array.from({ length: spokes }, (_, i) => {
      const spoke = block({ width: 0.026, depth: 0.03, height: rim * 0.72 }, { up: rim * 0.3 }, 'dark-grey');
      return spoke.rotateX((i / spokes) * 2 * Math.PI).translate(0, radius, y);
    }),
  ];
}

/** A curved sheet over a wheel. Angles are in degrees, from 0 at the front to 90 at the top. */
function mudguard({ y, radius }: Wheel, gap: number, width: number, from: number, to: number): BufferGeometry {
  const [edge, middle] = [radius + gap, radius + gap + width * 0.16];
  const outline = [[edge, -1], [middle, -0.62], [middle + 0.004, 0], [middle, 0.62], [edge, 1]].map(([out, side]) => new Vector2(out, (side! * width) / 2));
  const turn = Math.PI / 180;
  return new LatheGeometry(outline, 18, from * turn, (to - from) * turn).rotateZ(Math.PI / 2).translate(0, radius, y);
}

/** Number plates at the back and at the front. */
function plate(panel: Panel, width: number, height: number, place: Position, facing: 'front' | 'back', lean: number): BufferGeometry {
  const sheet = joined([
    block({ width: width + 0.012, depth: 0.004, height: height + 0.012 }, { y: -0.0026, up: -0.006 }, 'black'),
    pictured(width, height, panel, {}),
  ]).rotateX(-lean);
  return (facing === 'back' ? sheet.rotateY(Math.PI) : sheet).translate(place.x, place.up, place.y);
}

function mirrors(from: Position, glass: Position): BufferGeometry[] {
  return bothSides((side) => [
    rod(at(side * from.x, from.y, from.up), at(side * glass.x, glass.y + 0.012, glass.up), 0.005, 'black'),
    disc(0.045, 0.018, 'y', { ...glass, x: side * glass.x }, 'black', 18),
    disc(0.039, 0.002, 'y', { x: side * glass.x, y: glass.y - 0.0095, up: glass.up }, 'chrome', 18),
  ]);
}

/** A 100 cc motorcycle with a long flat seat, the kind that most people in India ride. */
function motorcycleModel(size: Size, detailed: boolean): BufferGeometry {
  const { body, rear, front } = PICKUP_PICTURES.motorcycle;
  const ahead: Wheel = { y: 0.69, radius: 0.298, tyre: 0.036 };
  const behind: Wheel = { y: -0.546, radius: 0.298, tyre: 0.04 };
  const shell = (parts: Section[], square = 2.6): BufferGeometry => painted(moulded(parts, 'y', { square, detailed }), body);
  return fitted(joined([
    ...wheelModel(ahead, 5, detailed),
    ...wheelModel(behind, 5, detailed),
    painted(mudguard(ahead, 0.014, 0.12, 25, 165), body),
    coloured(mudguard(behind, 0.03, 0.14, 62, 172), 'black'),
    // The fork, with its rubber gaiters, and what it steers.
    ...bothSides((side) => [
      rod(at(side * 0.09, 0.69, 0.298), at(side * 0.09, 0.56, 0.56), 0.024, 'grey'),
      rod(at(side * 0.09, 0.56, 0.56), at(side * 0.085, 0.41, 0.865), 0.017, 'chrome'),
    ]),
    block({ width: 0.24, depth: 0.05, height: 0.03 }, { y: 0.43, up: 0.8 }, 'black'),
    shell(sections([0.4, 0.89, 0.18, 0.13], [0.47, 0.885, 0.23, 0.19], [0.56, 0.875, 0.22, 0.19], [0.6, 0.87, 0.19, 0.16]), 3.4),
    block({ width: 0.165, depth: 0.02, height: 0.115 }, { y: 0.606, up: 0.812 }, 'white'),
    block({ width: 0.2, depth: 0.1, height: 0.012 }, { y: 0.575, up: 0.966 }, 'black'),
    joined([block({ width: 0.2, depth: 0.07, height: 0.05 }, {}, 'black'), ...[-1, 1].map((x) => disc(0.03, 0.004, 'up', { x: x * 0.05, up: 0.051 }, 'white', 14))]).rotateX(-0.5).translate(0, 0.955, 0.4),
    ...bothSides((side) => [
      rod(at(side * 0.1, 0.52, 0.86), at(side * 0.17, 0.52, 0.855), 0.008, 'black'),
      disc(0.028, 0.05, 'y', { x: side * 0.185, y: 0.52, up: 0.855 }, 'orange', 12),
    ]),
    plate(front, 0.24, 0.0383, at(0, 0.6, 0.74), 'front', 0.12),
    // The handlebar comes back towards the rider.
    bentRod([at(-0.35, 0.2, 0.965), at(-0.2, 0.31, 0.99), at(-0.09, 0.38, 0.93), at(0.09, 0.38, 0.93), at(0.2, 0.31, 0.99), at(0.35, 0.2, 0.965)], 0.011, 0.04, 'chrome'),
    ...bothSides((side) => [
      rod(at(side * 0.36, 0.193, 0.963), at(side * 0.255, 0.27, 0.98), 0.018, 'black'),
      rod(at(side * 0.24, 0.33, 0.965), at(side * 0.35, 0.265, 0.945), 0.005, 'chrome'),
    ]),
    ...mirrors(at(0.21, 0.3, 0.985), at(0.27, 0.27, 1.006)),
    // The tank, with its cap, the seat, and the panels below it.
    shell(sections([-0.13, 0.75, 0.15, 0.12], [-0.02, 0.765, 0.23, 0.19], [0.13, 0.785, 0.275, 0.235], [0.27, 0.79, 0.26, 0.225], [0.37, 0.785, 0.15, 0.15])),
    disc(0.03, 0.012, 'up', { y: 0.12, up: 0.904 }, 'chrome', 18),
    ...bothSides((side) => [block({ width: 0.004, depth: 0.15, height: 0.022 }, { x: side * 0.136, y: 0.14, up: 0.8 }, 'chrome')]),
    coloured(moulded(sections([-0.8, 0.812, 0.13, 0.045], [-0.72, 0.808, 0.22, 0.08], [-0.45, 0.79, 0.25, 0.085], [-0.22, 0.765, 0.24, 0.085], [-0.05, 0.77, 0.15, 0.07]), 'y', { square: 3.2, detailed }), 'rubber'),
    shell(sections([-0.38, 0.625, 0.17, 0.13], [-0.28, 0.61, 0.23, 0.2], [-0.14, 0.61, 0.23, 0.2], [-0.08, 0.62, 0.17, 0.14]), 3.6),
    shell(sections([-0.87, 0.755, 0.12, 0.07], [-0.78, 0.74, 0.19, 0.1], [-0.5, 0.715, 0.21, 0.11], [-0.3, 0.7, 0.18, 0.09]), 3.4),
    block({ width: 0.12, depth: 0.03, height: 0.06 }, { y: -0.875, up: 0.725 }, 'red'),
    bentRod([at(-0.115, -0.5, 0.77), at(-0.13, -0.88, 0.83), at(0.13, -0.88, 0.83), at(0.115, -0.5, 0.77)], 0.01, 0.05, 'chrome'),
    ...bothSides((side) => [disc(0.024, 0.045, 'y', { x: side * 0.12, y: -0.86, up: 0.7 }, 'orange', 12)]),
    plate(rear, 0.2, 0.1, at(0, -0.905, 0.55), 'back', -0.12),
    block({ width: 0.12, depth: 0.02, height: 0.2 }, { y: -0.885, up: 0.52 }, 'black'),
    // The engine: its cylinder points forward, and is covered in fins that cool it.
    disc(0.105, 0.2, 'x', { y: 0.02, up: 0.37 }, 'grey', 28),
    disc(0.082, 0.26, 'x', { y: 0.02, up: 0.37 }, 'steel', 28),
    disc(0.075, 0.23, 'x', { y: -0.13, up: 0.36 }, 'grey', 22),
    block({ width: 0.19, depth: 0.18, height: 0.13 }, { y: -0.06, up: 0.3 }, 'grey'),
    ...Array.from({ length: detailed ? 7 : 3 }, (_, i, step = 0.13 / (detailed ? 6 : 2)) => block({ width: 0.15, depth: detailed ? 0.008 : 0.03, height: 0.14 }, { y: 0.11 + i * step, up: 0.35 }, 'steel')),
    block({ width: 0.1, depth: 0.17, height: 0.1 }, { y: 0.17, up: 0.37 }, 'dark-grey'),
    block({ width: 0.12, depth: 0.05, height: 0.11 }, { y: 0.27, up: 0.365 }, 'grey'),
    block({ width: 0.13, depth: 0.3, height: 0.24 }, { y: -0.18, up: 0.44 }, 'black'),
    // The exhaust runs along the right-hand side.
    bentRod([at(-0.03, 0.27, 0.37), at(-0.05, 0.31, 0.25), at(-0.13, 0.14, 0.215), at(-0.15, -0.28, 0.235)], 0.016, 0.05, 'chrome'),
    rod(at(-0.15, -0.26, 0.235), at(-0.165, -0.88, 0.31), 0.042, 'chrome'),
    rod(at(-0.165, -0.88, 0.31), at(-0.1652, -0.888, 0.311), 0.022, 'black'),
    block({ width: 0.006, depth: 0.26, height: 0.05 }, { x: -0.2, y: -0.46, up: 0.235 }, 'dark-grey'),
    // The frame, the springs and the chain in its case.
    rod(at(0, 0.38, 0.78), at(0, 0.24, 0.33), 0.02, 'black'),
    rod(at(0, 0.38, 0.74), at(0, -0.1, 0.68), 0.022, 'black'),
    ...bothSides((side) => [
      rod(at(side * 0.09, -0.1, 0.35), at(side * 0.09, behind.y, behind.radius), 0.018, 'black'),
      rod(at(side * 0.125, -0.5, 0.33), at(side * 0.12, -0.42, 0.7), 0.012, 'chrome'),
      ...Array.from({ length: detailed ? 9 : 1 }, (_, i) => {
        const share = detailed ? 0.22 + i * 0.075 : 0.52;
        return disc(0.029, detailed ? 0.012 : 0.2, 'up', { x: side * 0.1225, y: -0.5 + 0.08 * share, up: 0.33 + 0.37 * share }, 'black', 14);
      }),
      rod(at(side * 0.1, 0.03, 0.27), at(side * 0.25, 0.03, 0.275), 0.014, 'rubber'),
      rod(at(side * 0.12, -0.3, 0.36), at(side * 0.23, -0.3, 0.365), 0.012, 'rubber'),
      rod(at(side * 0.07, -0.12, 0.28), at(side * 0.13, -0.17, 0.005), 0.012, 'black'),
      // Bars that keep the engine off the road when it falls over.
      bentRod([at(side * 0.03, 0.27, 0.56), at(side * 0.27, 0.27, 0.5), at(side * 0.27, 0.25, 0.32), at(side * 0.03, 0.2, 0.26)], 0.011, 0.05, 'chrome'),
    ]),
    block({ width: 0.03, depth: 0.46, height: 0.07 }, { x: 0.115, y: -0.33, up: 0.28 }, 'black'),
    // This rail on the left keeps the clothes of whoever sits sideways out of the wheel.
    ...[0.42, 0.5, 0.58, 0.66].map((up) => rod(at(0.165, -0.76, up), at(0.165, -0.3, up), 0.006, 'chrome')),
    ...[-0.76, -0.53, -0.3].map((y) => rod(at(0.165, y, 0.42), at(0.165, y, 0.68), 0.007, 'chrome')),
  ]), size);
}

/** A 110 cc scooter with a flat floor for the feet, and small wheels under wide panels. */
function scooterModel(size: Size, detailed: boolean): BufferGeometry {
  const { body, rear, front } = PICKUP_PICTURES.scooter;
  const ahead: Wheel = { y: 0.675, radius: 0.23, tyre: 0.044 };
  const behind: Wheel = { y: -0.585, radius: 0.215, tyre: 0.048 };
  const shell = (parts: Section[], along: 'y' | 'up' = 'y', square = 2.8, swept = 0): BufferGeometry => painted(moulded(parts, along, { square, swept, detailed }), body);
  return fitted(joined([
    ...wheelModel(ahead, 6, detailed),
    ...wheelModel(behind, 6, detailed),
    painted(mudguard(ahead, 0.03, 0.17, 22, 172), body),
    coloured(mudguard(behind, 0.03, 0.15, 95, 178), 'black'),
    ...bothSides((side) => [
      rod(at(side * 0.085, 0.675, 0.23), at(side * 0.075, 0.55, 0.45), 0.018, 'black'),
      rod(at(side * 0.09, -0.62, 0.24), at(side * 0.1, -0.56, 0.5), 0.02, 'black'),
      rod(at(side * 0.09, -0.24, 0.24), at(side * 0.15, -0.3, 0.005), 0.013, 'black'),
    ]),
    // The shield that keeps mud off the legs, and the panel inside it.
    shell(sections([0.27, 0.375, 0.34, 0.07], [0.38, 0.43, 0.42, 0.1], [0.55, 0.455, 0.44, 0.14], [0.72, 0.44, 0.4, 0.14], [0.86, 0.395, 0.3, 0.12], [0.95, 0.365, 0.18, 0.09]), 'up', 2.6, 0.075),
    coloured(moulded(sections([0.29, 0.335, 0.31, 0.03], [0.55, 0.37, 0.36, 0.04], [0.8, 0.345, 0.29, 0.04]), 'up', { square: 4, swept: 0.04, detailed }), 'dark-grey'),
    ...bothSides((side) => [block({ width: 0.075, depth: 0.03, height: 0.045 }, { x: side * 0.125, y: 0.487, up: 0.66 }, 'orange')]),
    plate(front, 0.24, 0.0383, at(0, 0.531, 0.6), 'front', -0.05),
    // The cover around the handlebar, with the lamp and the dials.
    shell(sections([0.235, 1.0, 0.24, 0.08], [0.3, 1.005, 0.34, 0.14], [0.39, 0.995, 0.3, 0.165], [0.455, 0.98, 0.2, 0.125], [0.475, 0.978, 0.15, 0.09])),
    coloured(moulded(sections([0.455, 0.98, 0.165, 0.1], [0.476, 0.978, 0.15, 0.085], [0.488, 0.977, 0.11, 0.06]), 'y', { square: 3, detailed }), 'white'),
    joined([block({ width: 0.17, depth: 0.075, height: 0.012 }, {}, 'black'), disc(0.026, 0.003, 'up', { up: 0.0135 }, 'white', 14)]).rotateX(0.35).translate(0, 1.06, 0.285),
    ...bothSides((side) => [
      rod(at(side * 0.14, 0.3, 1.01), at(side * 0.24, 0.27, 1.015), 0.013, 'chrome'),
      rod(at(side * 0.225, 0.275, 1.014), at(side * 0.345, 0.235, 1.02), 0.019, 'black'),
      rod(at(side * 0.2, 0.33, 1.0), at(side * 0.33, 0.3, 0.995), 0.006, 'chrome'),
    ]),
    ...mirrors(at(0.2, 0.29, 1.02), at(0.27, 0.25, 1.11)),
    // The floor for the feet has a ribbed mat.
    shell(sections([-0.16, 0.265, 0.3, 0.075], [0.1, 0.255, 0.345, 0.07], [0.38, 0.28, 0.32, 0.08]), 'y', 5),
    block({ width: 0.29, depth: 0.42, height: 0.008 }, { y: 0.1, up: 0.291 }, 'rubber'),
    ...(detailed ? Array.from({ length: 9 }, (_, i) => block({ width: 0.012, depth: 0.38, height: 0.004 }, { x: (i - 4) * 0.03, y: 0.1, up: 0.299 }, 'dark-grey')) : []),
    shell(sections([-0.12, 0.49, 0.24, 0.4], [-0.2, 0.505, 0.33, 0.43], [-0.42, 0.545, 0.385, 0.38], [-0.66, 0.6, 0.33, 0.28], [-0.83, 0.655, 0.21, 0.16], [-0.88, 0.665, 0.14, 0.1]).toReversed()),
    ...bothSides((side) => [block({ width: 0.004, depth: 0.13, height: 0.018 }, { x: side * 0.1935, y: -0.42, up: 0.56 }, 'chrome')]),
    coloured(moulded(sections([-0.82, 0.79, 0.12, 0.05], [-0.74, 0.79, 0.23, 0.085], [-0.5, 0.775, 0.29, 0.1], [-0.26, 0.755, 0.28, 0.1], [-0.12, 0.745, 0.18, 0.075]), 'y', { square: 3, detailed }), 'rubber'),
    bentRod([at(-0.145, -0.62, 0.765), at(-0.135, -0.88, 0.8), at(0.135, -0.88, 0.8), at(0.145, -0.62, 0.765)], 0.012, 0.05, 'grey'),
    block({ width: 0.15, depth: 0.03, height: 0.06 }, { y: -0.878, up: 0.64 }, 'red'),
    ...bothSides((side) => [block({ width: 0.05, depth: 0.03, height: 0.04 }, { x: side * 0.095, y: -0.855, up: 0.645 }, 'orange')]),
    block({ width: 0.15, depth: 0.012, height: 0.3 }, { y: -0.872, up: 0.35 }, 'black'),
    plate(rear, 0.2, 0.1, at(0, -0.89, 0.47), 'back', 0),
    // The engine swings with the back wheel: its belt drive is on the left, and the exhaust on the right.
    coloured(moulded(sections([-0.66, 0.235, 0.09, 0.16], [-0.5, 0.23, 0.11, 0.17], [-0.25, 0.25, 0.1, 0.15]), 'y', { square: 4, detailed }), 'grey').translate(0.135, 0, 0),
    block({ width: 0.2, depth: 0.24, height: 0.16 }, { x: 0.02, y: -0.22, up: 0.2 }, 'dark-grey'),
    bentRod([at(-0.06, -0.12, 0.22), at(-0.14, -0.16, 0.18), at(-0.155, -0.4, 0.2)], 0.015, 0.03, 'dark-grey'),
    rod(at(-0.155, -0.38, 0.205), at(-0.165, -0.84, 0.275), 0.05, 'black'),
    block({ width: 0.006, depth: 0.28, height: 0.06 }, { x: -0.213, y: -0.6, up: 0.215 }, 'chrome'),
  ]), size);
}
