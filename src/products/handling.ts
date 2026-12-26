import type { Equipment } from '../layout/equipment.ts';
import type { Position } from '../layout/types.ts';
import { packOf, productById } from './catalogue.ts';
import { LABEL_BAND } from './print-layout.ts';
import type { Unit } from './stock.ts';
import type { Product } from './types.ts';

/** One way to hold something: with one gripper, or between two hands or arms. */
export interface Grasp {
  way: 'suction' | 'pinch' | 'two hands';
  on: 'top' | 'front' | 'sides' | 'front and back' | 'body' | 'neck' | 'seal' | 'rim' | 'edge';
  /** From the middle of the base: x to the right, y to the front, and up. */
  point: Position;
  /** How far apart the fingers or hands are. Around film and paper they close all the way. */
  opening?: number;
}

/** What a typical robot gripper can do. These are starting guesses, to be tested in simulation. */
const GRIPPER = { opening: 0.11, suctionCup: 0.04 } as const;
/** Wider or heavier things take two hands. */
const ONE_HAND = { width: 0.16, weight: 2 } as const;
/** Lifting more than this by its seal could tear the film. */
const SEAL_HOLDS = 1.5;
/** Where a bottle's neck is, as a share of its height, and how wide it is. */
export const NECK = { height: 0.88, width: 0.03 } as const;
/** The lid of a can lies a little below its rim. A share of its height. */
export const CAN_LID = 0.975;
/** Tubs are narrower at the bottom of the label than at the top. Shares of the full width. */
export const TUB = { bottom: 0.806, top: 0.97 } as const;

/** Where the weight is centred, measured from the middle of the base. */
export function balancePoint(product: Product): Position {
  return { x: 0, y: 0, up: product.size.height * packOf(product).balance };
}

export function handsNeeded({ size, weight }: Product): 1 | 2 {
  return weight > ONE_HAND.weight || Math.min(size.width, size.depth) > ONE_HAND.width ? 2 : 1;
}

/** How wide a round pack is around its middle, at a height within its label. */
function bodyWidth(product: Product, up: number): number {
  const { width, height } = product.size;
  if (packOf(product).shape !== 'tub') return width;
  const { from, to } = LABEL_BAND.tub;
  return width * (TUB.bottom + ((TUB.top - TUB.bottom) * (up / height - from)) / (to - from));
}

/** The ways to hold a product, easiest first. */
export function graspsFor(product: Product): Grasp[] {
  const { width, depth, height } = product.size;
  const { shape } = packOf(product);
  const held = balancePoint(product);
  const lid = shape === 'can' ? height * CAN_LID : height;
  const top: Grasp = { way: 'suction', on: 'top', point: { x: 0, y: 0, up: lid } };

  if (shape === 'box') {
    return [
      ...(Math.min(width, depth) >= GRIPPER.suctionCup ? [top] : []),
      ...(Math.min(width, height) >= GRIPPER.suctionCup
        ? [{ way: 'suction', on: 'front', point: { ...held, y: depth / 2 } } as const]
        : []),
      ...(width <= GRIPPER.opening ? [{ way: 'pinch', on: 'sides', point: held, opening: width } as const] : []),
      ...(depth <= GRIPPER.opening
        ? [{ way: 'pinch', on: 'front and back', point: held, opening: depth } as const]
        : []),
    ];
  }
  if (shape === 'packet') {
    return [
      { way: 'suction', on: 'front', point: { ...held, y: depth / 2 } },
      ...(product.weight <= SEAL_HOLDS ? [{ way: 'pinch', on: 'seal', point: { x: 0, y: 0, up: height } } as const] : []),
    ];
  }
  const body = bodyWidth(product, held.up);
  return [
    ...(body <= GRIPPER.opening ? [{ way: 'pinch', on: 'body', point: held, opening: body } as const] : []),
    ...(shape === 'bottle'
      ? [{ way: 'pinch', on: 'neck', point: { x: 0, y: 0, up: height * NECK.height }, opening: NECK.width } as const]
      : [top]),
  ];
}

/** The same, but measured from the base of one unit as it is on the shelf. */
export function graspsOn({ product, packet }: Unit): Grasp[] {
  if (!packet) return graspsFor(product);
  const { model, scale } = packet;
  return graspsFor(product).map((grasp) => {
    const { x, y, up } = grasp.on === 'seal' ? model.seal : model.front;
    return { ...grasp, point: { x: x * scale.width, y: y * scale.depth, up: up * scale.height } };
  });
}

/** With everything that is in it. */
export function weightOf({ handling, holds }: Equipment): number {
  return handling.weight + (holds ? holds.count * productById(holds.product).weight : 0);
}

/** The ways to hold a crate, carton or other thing that is not a product, easiest first. */
export function equipmentGrasps({ type, size, handling }: Equipment): Grasp[] {
  const { width, depth, height } = size;
  const edge = (up: number, y = 0): Position => ({ x: 0, y, up });
  const between = (up: number, opening: number): Grasp => ({ way: 'two hands', on: 'sides', point: edge(up), opening });
  switch (type) {
    case 'crate':
      return [between(height * 0.95, width), { way: 'pinch', on: 'rim', point: edge(height * 0.95, depth / 2) }];
    case 'stool':
      return [between(height * 0.97, width * 0.78)];
    case 'cardboard-tray':
      return [{ way: 'pinch', on: 'edge', point: edge(height, -depth / 2) }];
    case 'paper-sign':
      return [{ way: 'pinch', on: 'edge', point: edge(0) }];
    case 'open-carton':
      return [between(height * handling.balance, width)];
    default:
      return [between(height * handling.balance, width), { way: 'suction', on: 'top', point: edge(height) }];
  }
}
