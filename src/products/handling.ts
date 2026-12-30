import type { Equipment } from '../layout/equipment.ts';
import type { Position } from '../layout/types.ts';
import { heapsOf, packOf } from './catalogue.ts';
import { LABEL_BAND } from './print-layout.ts';
import type { Unit } from './stock.ts';
import type { Product } from './types.ts';

type LyingPacket = NonNullable<Unit['packet']>;

/** One way to hold something: with one gripper, or between two hands or arms. */
export interface Grasp {
  way: 'suction' | 'pinch' | 'two hands';
  on: 'top' | 'front' | 'sides' | 'front and back' | 'body' | 'neck' | 'seal' | 'rim' | 'edge' | 'handles' | 'ends' | 'underneath';
  /** From the middle of the base: x to the right, y to the front, and up. For loose pieces on a shelf, see `graspsOn`. */
  point: Position;
  /** How far apart the fingers or hands are. Around film and paper they close all the way. */
  opening?: number;
  /** Whether they are in front and behind, instead of left and right. */
  lengthways?: boolean;
}

/** What a typical robot gripper can do. These are starting guesses, to be tested in simulation. */
const GRIPPER = { opening: 0.11, suctionCup: 0.04 } as const;
/** Wider or heavier things take two hands. */
const ONE_HAND = { width: 0.16, weight: 2 } as const;
/** Lifting more than this by its seal could tear the film. */
const SEAL_HOLDS = 1.5;
/** Where the neck is, as a share of the height, and how wide it is, as a share of the width. */
export const NECK = { bottle: { height: 0.88, width: 0.4 }, 'water-jar': { height: 0.9, width: 0.21 } } as const;
/** Height of the front of a bin. It is lower than the back, so that hands can get in. */
export const BIN_LIP = 0.1;
/** The lid of a can lies a little below its rim. A share of its height. */
export const CAN_LID = 0.975;
/** Height of the grips in the ends of an insulated box. */
export const BOX_GRIP = 0.2;
/** Tubs are narrower at the bottom of the label than at the top. Shares of the full width. */
export const TUB = { bottom: 0.806, top: 0.97 } as const;

/** Where the weight is centred when it stands, measured from the middle of the base. */
export function balancePoint(product: Product): Position {
  return { x: 0, y: 0, up: product.size.height * packOf(product).balance };
}

/** The same, but for one unit as it is on the shelf. Packets lie down there. Loose pieces are measured from their own middle. */
export function balanceOn({ product, packet, piece }: Unit): Position {
  if (piece) return { x: 0, y: 0, up: 0 };
  return packet ? middleOf(packet) : balancePoint(product);
}

export function handsNeeded(product: Product): 1 | 2 {
  const { size, weight } = product;
  if (weight > ONE_HAND.weight) return 2;
  if (packOf(product).shape !== 'produce') return Math.min(size.width, size.depth) > ONE_HAND.width ? 2 : 1;
  // Bags and nets hang from one hand. Loose pieces have no lid or neck, so the hand has to fit around them.
  return !heapsOf(product).cover && Math.min(size.width, size.depth) > GRIPPER.opening ? 2 : 1;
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
  const { shape, woven } = packOf(product);
  const held = balancePoint(product);
  const lid = shape === 'can' ? height * CAN_LID : height;
  const top: Grasp = { way: 'suction', on: 'top', point: { x: 0, y: 0, up: lid } };

  const heavy = handsNeeded(product) === 2;
  const hands: Grasp = { way: 'two hands', on: 'sides', point: held, opening: width };

  if (shape === 'case') return [hands];
  if (shape === 'water-jar') {
    const neck = NECK[shape];
    return [
      { ...hands, on: 'body' },
      { way: 'pinch', on: 'neck', point: { x: 0, y: 0, up: height * neck.height }, opening: width * neck.width },
    ];
  }
  if (shape === 'box') {
    return [
      ...(heavy ? [hands] : []),
      ...(Math.min(width, depth) >= GRIPPER.suctionCup ? [top] : []),
      ...(Math.min(width, height) >= GRIPPER.suctionCup
        ? [{ way: 'suction', on: 'front', point: { ...held, y: depth / 2 } } as const]
        : []),
      ...(width <= GRIPPER.opening ? [{ way: 'pinch', on: 'sides', point: held, opening: width } as const] : []),
      ...(depth <= GRIPPER.opening
        ? [{ way: 'pinch', on: 'front and back', point: held, opening: depth, lengthways: true } as const]
        : []),
    ];
  }
  if (shape === 'packet') {
    // Large sacks sag, so they are scooped up from below.
    if (woven) return [{ ...hands, on: 'underneath' }, hands];
    return [
      ...(heavy ? [hands] : []),
      { way: 'suction', on: 'front', point: { ...held, y: depth / 2 } },
      ...(product.weight <= SEAL_HOLDS ? [{ way: 'pinch', on: 'seal', point: { x: 0, y: 0, up: height } } as const] : []),
    ];
  }
  if (shape === 'produce') return produceGrasps(product);
  const body = bodyWidth(product, held.up);
  return [
    ...(heavy ? [{ ...hands, on: 'body', opening: body } as const] : []),
    ...(body <= GRIPPER.opening ? [{ way: 'pinch', on: 'body', point: held, opening: body } as const] : []),
    ...(shape === 'bottle'
      ? [{ way: 'pinch', on: 'neck', point: { x: 0, y: 0, up: height * NECK.bottle.height }, opening: width * NECK.bottle.width } as const]
      : [top]),
  ];
}

/** Loose pieces are held across where they are narrowest, bags by their edge and nets by the knot at the back. */
function produceGrasps(product: Product): Grasp[] {
  const { width, depth, height } = product.size;
  const { cover } = heapsOf(product);
  const at = (y: number): Position => ({ x: 0, y, up: height / 2 });
  if (cover === 'film') return [{ way: 'pinch', on: 'edge', point: at(depth / 2) }];
  if (cover === 'net') return [{ way: 'pinch', on: 'neck', point: at(-depth / 2) }];
  return [{
    way: handsNeeded(product) === 2 ? 'two hands' : 'pinch',
    on: width <= depth ? 'sides' : 'front and back',
    point: at(0),
    opening: Math.min(width, depth),
    lengthways: width > depth,
  }];
}

/**
 * The same, but measured from the base of one unit as it is on the shelf.
 * Loose pieces lie any way up, so theirs are measured from the middle of the
 * piece and turn with it.
 */
export function graspsOn({ product, packet, piece }: Unit): Grasp[] {
  if (piece) {
    return graspsFor(product).map(({ point: { x, y, up }, opening, ...grasp }) => ({
      ...grasp,
      point: { x: x * piece.scale, y: y * piece.scale, up: (up - product.size.height / 2) * piece.scale },
      ...(opening !== undefined && { opening: opening * piece.scale }),
    }));
  }
  if (!packet) return graspsFor(product);
  const { model, scale } = packet;
  return graspsFor(product).map((grasp) => {
    if (grasp.on === 'underneath') return belowPacket(grasp, packet);
    if (grasp.way === 'two hands') return aroundPacket(grasp, packet);
    const { x, y, up } = grasp.on === 'seal' ? model.seal : model.front;
    return { ...grasp, point: { x: x * scale.width, y: y * scale.depth, up: up * scale.height } };
  });
}

/** Hands go on either side of a packet where it is narrowest, whichever way it lies. */
function aroundPacket(grasp: Grasp, packet: LyingPacket): Grasp {
  const { model: { low, high }, scale } = packet;
  const [width, depth] = [(high.x - low.x) * scale.width, (high.y - low.y) * scale.depth];
  return {
    ...grasp,
    on: width <= depth ? 'sides' : 'front and back',
    point: middleOf(packet),
    opening: Math.min(width, depth),
    lengthways: width > depth,
  };
}

/** Two hands under a packet that lies down, each a quarter of its length from the end. */
function belowPacket(grasp: Grasp, packet: LyingPacket): Grasp {
  const { model: { low, high }, scale } = packet;
  const { x, y } = middleOf(packet);
  const [width, depth] = [(high.x - low.x) * scale.width, (high.y - low.y) * scale.depth];
  return { ...grasp, point: { x, y, up: low.up * scale.height }, opening: Math.max(width, depth) / 2, lengthways: depth > width };
}

/** The middle of a packet as it lies in its pile, which is about where its weight is centred. */
function middleOf({ model: { low, high }, scale }: LyingPacket): Position {
  return {
    x: ((low.x + high.x) / 2) * scale.width,
    y: ((low.y + high.y) / 2) * scale.depth,
    up: ((low.up + high.up) / 2) * scale.height,
  };
}

/** The ways to hold a crate, carton or other thing that is not a product, easiest first. */
export function equipmentGrasps({ type, size, handling }: Equipment): Grasp[] {
  const { width, depth, height } = size;
  const edge = (up: number, y = 0): Position => ({ x: 0, y, up });
  const between = (up: number, opening: number): Grasp => ({ way: 'two hands', on: 'sides', point: edge(up), opening });
  /** Held between the fingers, at its front, its back or in its middle. */
  const pinch = (on: Grasp['on'], up: number, y: number, opening: number): Grasp => ({ way: 'pinch', on, point: edge(up, y), opening });
  const handle = (up: number, opening: number): Grasp => ({ ...between(up, opening), on: 'handles', point: edge(up, -depth * 0.47) });
  switch (type) {
    case 'crate':
    case 'reject-crate':
      // Fingers go through the holes, and lift the rim from below.
      return [{ ...between(height * 0.88, width), on: 'handles' }, { way: 'pinch', on: 'rim', point: edge(height * 0.95, depth / 2) }];
    case 'milk-crate':
      return [{ ...between(height * 0.86, width), on: 'handles' }];
    case 'insulated-box':
    case 'open-insulated-box':
      // The grips are moulded into the short ends.
      return [{ ...between(BOX_GRIP, depth), on: 'ends', lengthways: true }];
    case 'broom-bundle':
    case 'mop-bundle':
      // Long and floppy, so the hands go far apart.
      return [{ ...between(0, depth / 2), on: 'underneath', lengthways: true }];
    case 'bucket-stack':
      return [{ ...between(height * 0.45, width * 0.9), on: 'body' }, { way: 'pinch', on: 'rim', point: edge(height * 0.98, depth * 0.47) }];
    case 'pallet':
    case 'pallet-wide':
      return [between(height / 2, width)];
    case 'stool':
      return [between(height * 0.97, width * 0.78)];
    case 'blue-bin':
      return [{ way: 'pinch', on: 'rim', point: edge(BIN_LIP, depth / 2) }];
    case 'cardboard-tray':
      return [{ way: 'pinch', on: 'edge', point: edge(height, -depth / 2) }];
    case 'paper-sign':
    case 'name-strip':
      return [{ way: 'pinch', on: 'edge', point: edge(0) }];
    // These roll, so they are pushed and pulled by the handle at the back.
    case 'platform-trolley':
      return [handle(height * 0.98, width * 0.7)];
    case 'waste-bin':
      return [handle(height * 0.88, width * 0.7)];
    case 'pallet-truck':
      return [handle(height * 0.98, width * 0.5)];
    case 'handheld-scanner':
      return [pinch('sides', height / 2, 0, width)];
    case 'tape-gun':
      return [pinch('handles', height * 0.3, depth * 0.4, 0.03)];
    case 'clipboard':
    case 'keyboard':
      return [pinch('edge', height / 2, depth / 2, height)];
    case 'wall-sign':
    case 'uniform-rail':
    case 'punch-machine':
      return [pinch('edge', height, 0, depth)];
    case 'fire-extinguisher':
      return [pinch('handles', height * 0.94, depth * 0.1, 0.04)];
    // Heavy bags are held from both sides. The folded top carries less.
    case 'packed-bag':
    case 'low-packed-bag':
      return [between(height * 0.35, width), pinch('edge', height * 0.95, 0, 0)];
    case 'paper-bag':
      return [pinch('rim', height * 0.97, depth / 2, 0), between(height * 0.4, width)];
    case 'bag-bundle':
      return [pinch('edge', height / 2, depth / 2, height)];
    // Two hands on the handlebar, to push it.
    case 'motorcycle':
      return [{ ...between(height * 0.92, width * 0.9), on: 'handles', point: edge(height * 0.92, depth * 0.1) }];
    case 'scooter':
      return [{ ...between(height * 0.88, width * 0.9), on: 'handles', point: edge(height * 0.88, depth * 0.14) }];
    case 'open-carton':
    case 'open-small-carton':
    case 'crushed-carton':
    case 'flat-cartons':
    case 'steel-table':
    case 'checking-table':
    case 'office-desk':
    case 'office-chair':
    case 'locker-column':
    case 'water-dispenser':
    case 'dock-step':
    case 'crate-dolly':
    case 'laptop':
    case 'monitor':
    case 'cctv-screen':
    case 'notice-board':
    case 'wall-clock':
    case 'first-aid-box':
    case 'weighing-scale':
    case 'packing-table':
    case 'order-screen':
    case 'label-printer':
    case 'pickup-screen':
    case 'pickup-counter':
    case 'bench':
    case 'delivery-bag':
    case 'helmet':
    case 'shop-sign':
      return [between(height * handling.balance, width)];
    default:
      return [between(height * handling.balance, width), { way: 'suction', on: 'top', point: edge(height) }];
  }
}
