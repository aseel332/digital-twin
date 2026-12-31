import { turnedBy, turnPoint, UPRIGHT } from '../../src/layout/rotation.ts';
import type { Box, Position } from '../../src/layout/types.ts';
import { goodsIn, together } from '../../src/parcels/goods.ts';
import { parcelsIn, patternOf, sortOf } from '../../src/parcels/parcels.ts';
import { readItem, writeItem } from '../../src/parcels/saved.ts';
import type { SavedFill, SavedLoad } from '../../src/parcels/types.ts';
import { flatPacketsOf, packOf, productById } from '../../src/products/catalogue.ts';
import { seededRandom } from '../../src/random.ts';
import { bodyOf, shuffled, typeOf } from './fill.ts';
import { pack, type Packed, type Piece, type Way } from './packing.ts';
import { type Barrier, type Body, cornersOf, Simulation, type World } from './physics.ts';
import { containerShape, extentsOf, shapePoints } from './shapes.ts';

/** One parcel, ready to be loaded. */
export interface Parcel {
  sort: string;
  fill?: string;
  look: number;
  body: Body;
  piece: Piece;
  low: Position;
  high: Position;
  /** For crates: the space around their foot, in the rim of another. */
  play?: number;
}

/** What lies in a crate, and how high it comes. */
export type Fills = Record<string, SavedFill>;

/** The inside of the truck, with the middle of its floor at 0, 0, 0. Its door is at the high end of x. */
const { width: LONG, depth: WIDE, height: TALL, up: ABOVE_GROUND } = typeOf('truck').inside!;
const SPACE: Box = { x: -LONG / 2, y: -WIDE / 2, up: 0, width: LONG, depth: WIDE, height: TALL };
/** Seconds for each step of the simulation. */
export const STEP = 0.004;
/** A tidy load has this many stacks along the truck and across it. */
const STACKS = { along: 7, across: 3, high: 6 } as const;
/** The driver leaves this much space under the roof, to be able to lift things out. */
const HEADROOM = 0.03;
/** How far things are from where they were meant to be, in metres and radians. */
const LOOSE = { tidy: { place: 0.004, turn: 0.006 }, mixed: { place: 0.006, turn: 0.02 }, messy: { place: 0.03, turn: 0.28 } } as const;
/** And how far a crate is from the one it was pushed into, as shares of the space around its foot. */
const PUSHED_IN = { place: 0.5, turn: 0.3 } as const;
/** What a truck does to its load, compared with gravity: hard braking, sharp turns and potholes. EN 12195-1 has loads tied down for 0.8, 0.5 and 0.2. */
const DRIVE = { braking: 0.8, starting: 0.5, turning: 0.5, bumps: 0.35 } as const;
/** From the most to the least careful to load, by kind. Heavy things go in first, and frozen food last. */
const ORDER = ['sack', 'wrapped', 'crate', 'carton', 'milk-crate', 'odd', 'insulated'];
const LAST = new Set(['odd', 'insulated']);
/** Parcels that would fall out when the door opens are taken away. With more than this many, the load is tried again. */
const MOST_FALLEN = 12;
/** A load that still moves after this many seconds is tried again too. Most rest within 4, and the others often never do. */
export const RESTS_WITHIN = 8;
/** Only about one in five badly packed loads comes to rest. */
export const MOST_TRIES = 24;
/** With the door open, things may lean out this far, in metres. */
const LEANS_OUT = 0.015;

/**
 * Loads a truck in one of the patterns. The same pattern and seed always give
 * the same load. Every load has at least one of each kind that belongs in it.
 */
export function loadTruck(pattern: string, seed: number, fills: Fills): { load: SavedLoad; world: World } {
  for (let attempt = 0; attempt < MOST_TRIES; attempt++) {
    const done = tryTruck(pattern, seed, attempt, fills);
    if (done) return done;
  }
  throw new Error(`Nothing works for load "${pattern}" ${seed}`);
}

/** One try to load a truck. Gives nothing if a kind of parcel is missing, if too many fall out, or if they never come to rest. */
export function tryTruck(pattern: string, seed: number, attempt: number, fills: Fills): { load: SavedLoad; world: World } | undefined {
  const random = seededRandom(`${pattern} ${seed} ${attempt}`);
  const { bodies, parcels } = arrange(pattern, random, fills);
  const kinds = new Set(Object.keys(parcelsIn(patternOf(pattern))).map((sort) => sortOf(sort).kind));
  const has = (names: Set<string>): boolean => new Set(parcels.filter(({ body }) => names.has(body.name)).map(({ sort }) => sortOf(sort).kind)).size === kinds.size;
  if (!has(new Set(bodies.map(({ name }) => name)))) return undefined;
  const settled = settle(`${pattern}-${seed}`, bodies, pattern === 'shifted' ? drive(random) : undefined);
  const names = new Set(settled?.world.bodies.map(({ name }) => name));
  if (!settled || !has(names)) return undefined;
  return { world: settled.world, load: saved(parcels.filter(({ body }) => names.has(body.name)), settled) };
}

/** The world as it was saved, ready to be simulated further or exported. `barriers` are the truck or trolley, and the floor around it. */
export function worldOf(name: string, { sorts, parcels }: SavedLoad, fills: Fills, barriers = [...truckWalls(false), GROUND]): World {
  const bodies = parcels.map(readItem).map(({ index, look, place, rotation }, i): Body => {
    const { sort, fill } = sorts[index]!;
    return { ...parcelOf(sort, fill, look, i, fills).body, place, rotation };
  });
  return { name, bodies, barriers, step: STEP };
}

function arrange(pattern: string, random: () => number, fills: Fills): { parcels: Parcel[]; bodies: Body[] } {
  const wanted = Object.entries(parcelsIn(patternOf(pattern))).flatMap(([sort, count]) => Array.from({ length: count }, () => sort));
  const parcels = wanted.map((sort, i) => anyParcel(sort, i, random, fills));
  const loose = pattern === 'tidy' || pattern === 'messy' ? LOOSE[pattern] : LOOSE.mixed;
  const places = pattern === 'tidy' ? stacks(parcels, random) : pattern === 'messy' ? jumble(parcels, random) : carefully(parcels, random);
  return putDown(parcels, places, loose, random, ({ up }, i) => (pattern === 'messy' ? 0.02 * i / 10 : 0.0005 * Math.round(up / 0.2)));
}

/** One parcel of a sort, packed with any of the things that belong in it. */
export function anyParcel(sort: string, number: number, random: () => number, fills: Fills): Parcel {
  const { mixes, product } = sortOf(sort);
  const choices = Object.keys(fills).filter((name) => mixes?.includes(fills[name]!.mix ?? ''));
  const fill = choices[Math.floor(random() * choices.length)];
  if (mixes && !fill) throw new Error(`Nothing is packed for "${sort}"`);
  const looks = product && packOf(productById(product)).shape === 'packet' ? flatPacketsOf(productById(product)).length : 1;
  return parcelOf(sort, fill, Math.floor(random() * looks), number, fills);
}

/** Puts parcels in their places, each a little off, as people do. `lift` is how far above its place each one is let go. */
export function putDown(
  parcels: Parcel[], places: Packed[], loose: { place: number; turn: number }, random: () => number, lift: (box: Box, number: number) => number,
): { parcels: Parcel[]; bodies: Body[] } {
  const byId = new Map(parcels.map((parcel) => [parcel.piece.id, parcel]));
  const loaded = places.map(({ piece }) => byId.get(piece.id)!);
  const nudge = (by: number): number => (random() * 2 - 1) * by;
  /** How far each one is from its place. A crate in the rim of another can't be far from that one. */
  const off = new Map<Packed, { x: number; y: number; turn: number }>();
  const bodies = places.map((packed, i): Body => {
    const { box, sideways, within } = packed;
    const { body, low, high, play = 0 } = loaded[i]!;
    const below = within && off.get(within)!;
    const apart = below ? { place: play * PUSHED_IN.place, turn: (play * PUSHED_IN.turn) / (Math.max(box.width, box.depth) / 2) } : loose;
    const flipped = random() < 0.5 ? Math.PI : 0;
    const own = { turn: (below?.turn ?? 0) + nudge(apart.turn), x: (below?.x ?? 0) + nudge(apart.place), y: (below?.y ?? 0) + nudge(apart.place) };
    off.set(packed, own);
    const turn = (sideways ? Math.PI / 2 : 0) + flipped + own.turn;
    const middle = turnPoint(turnedBy(UPRIGHT, turn), { x: (low.x + high.x) / 2, y: (low.y + high.y) / 2, up: 0 });
    return {
      ...body,
      rotation: turnedBy(UPRIGHT, turn),
      place: {
        x: box.x + box.width / 2 - middle.x + own.x,
        y: box.y + box.depth / 2 - middle.y + own.y,
        up: box.up - low.up + lift(box, i),
      },
    };
  });
  return { parcels: loaded, bodies };
}

/** Straight stacks from the cab to the door. The last ones may not reach the top. */
function stacks(parcels: Parcel[], random: () => number): Packed[] {
  const { along, across, high } = STACKS;
  const count = along * across * high - Math.floor(random() * (along * across + 1));
  const { width, depth, height } = parcels[0]!.piece.size;
  const step = { x: width + 0.012, y: (WIDE - 0.02) / across };
  const packed: Packed[] = [];
  parcels.slice(0, count).forEach(({ piece }, i) => {
    // The lower layers are always full, and the top one is filled from the cab.
    const layer = Math.floor(i / (along * across));
    const spot = i % (along * across);
    const [x, y] = [SPACE.x + 0.012 + Math.floor(spot / across) * step.x, SPACE.y + 0.01 + (spot % across) * step.y + (step.y - depth) / 2];
    const within = packed[i - along * across];
    packed.push({ piece, sideways: false, box: { x, y, up: layer * (height - (piece.foot?.into ?? 0)), width, depth, height }, ...(within && { within }) });
  });
  return packed;
}

/**
 * Heavy things first and lowest, from the cab to the door, with nothing on top
 * of what can't carry it. The goods come from two warehouses, so this happens
 * twice. Frozen food and long bundles always go in last.
 */
function carefully(parcels: Parcel[], random: () => number): Packed[] {
  const rank = ({ sort }: Parcel): number => {
    const place = ORDER.indexOf(sortOf(sort).kind);
    return place + (random() < 0.5 || LAST.has(sortOf(sort).kind) ? ORDER.length : 0);
  };
  const order = parcels
    .map((parcel) => ({ parcel, order: rank(parcel) * 100 - parcel.piece.weight * (0.7 + 0.6 * random()) }))
    .toSorted((a, b) => a.order - b.order);
  const way: Way = {
    ...{ gap: 0.008, top: TALL - HEADROOM, support: 0.7, careful: true },
    score: ({ x, y, up, width, height }) => (x + width - SPACE.x) + 0.45 * (up + height) + 0.02 * (y - SPACE.y),
  };
  return pack(order.map(({ parcel }) => parcel.piece), SPACE, way);
}

/** Whatever comes to hand goes wherever it fits, without a thought for weight. */
function jumble(parcels: Parcel[], random: () => number): Packed[] {
  const way: Way = {
    ...{ gap: 0.02, top: TALL - HEADROOM, support: 0.4, careful: false },
    score: ({ x, up, width, height }) => (x + width - SPACE.x) * 0.6 + 0.3 * (up + height) + 0.9 * random(),
  };
  return pack(shuffled(parcels, random).map(({ piece }) => piece), SPACE, way);
}

/** Lets a load come to rest with the door closed, and then opens the door. Gives nothing if too many parcels fall out, or if it never comes to rest. */
function settle(name: string, bodies: Body[], pull?: { seconds: number; at: (time: number) => Position }): { world: World; on: number[][] } | undefined {
  const closed = new Simulation({ name, bodies, barriers: truckWalls(true), step: STEP });
  closed.run(0.5).settle(3);
  if (pull) closed.run(pull.seconds, pull.at).settle(4);
  const before = bodies.map((body, i) => ({ ...body, ...closed.poses()[i]! }));
  closed.close();

  for (let kept = before; before.length - kept.length <= MOST_FALLEN; ) {
    const world = { name, bodies: kept, barriers: truckWalls(false), step: STEP };
    const open = new Simulation(world);
    const now = (): Body[] => open.poses().map((pose, i) => ({ ...kept[i]!, ...pose }));
    open.run(0.75).settle(3);
    // What falls out never comes to rest, so there is no need to wait for it.
    const resting = now().every(isInside) && open.rests(RESTS_WITHIN);
    const [after, on] = [now(), open.supports()];
    open.close();
    const staying = after.map(isInside);
    if (!staying.includes(false)) return resting ? { world: { ...world, bodies: after }, on } : undefined;
    // Goes back to before they fell, so that they don't take others with them.
    kept = kept.filter((_, i) => staying[i]);
  }
  return undefined;
}

function isInside(body: Body): boolean {
  const { low, high } = extentsOf(cornersOf(body, body));
  return low.up > -0.02 && high.x < LONG / 2 + LEANS_OUT && high.up < TALL;
}

/** A short, rough drive: hard braking, sharp turns and a few potholes, in a different order each time. */
function drive(random: () => number): { seconds: number; at: (time: number) => Position } {
  const events = shuffled(
    [
      { x: -DRIVE.braking, y: 0 },
      { x: DRIVE.starting, y: 0 },
      { x: 0, y: DRIVE.turning },
      { x: 0, y: -DRIVE.turning },
      { x: -DRIVE.braking, y: DRIVE.turning * 0.6 },
    ],
    random,
  );
  const each = 1.1;
  return {
    seconds: events.length * each,
    at: (time) => {
      const { x, y } = events[Math.min(events.length - 1, Math.floor(time / each))]!;
      // It builds up and fades away again, like a foot on the brake.
      const strength = Math.sin((Math.PI * (time % each)) / each) ** 0.5;
      const bump = Math.sin(time * 2 * Math.PI * 3.1) * Math.sin(time * 1.7) * DRIVE.bumps;
      return { x: x * strength, y: y * strength, up: -1 + bump };
    },
  };
}

/** What is kept of a load that has come to rest. `on` says which parcels each one rests on. */
export function saved(parcels: Parcel[], { world: { bodies }, on }: { world: World; on: number[][] }): SavedLoad {
  const names = parcels.map(({ sort, fill }) => (fill ? `${sort}/${fill}` : sort));
  const distinct = [...new Set(names)].sort();
  return {
    sorts: distinct.map((name) => {
      const [sort, fill] = name.split('/');
      return { sort: sort!, ...(fill && { fill }) };
    }),
    parcels: bodies.map(({ place, rotation }, i) => writeItem({ index: distinct.indexOf(names[i]!), look: parcels[i]!.look, place, rotation, on: on[i]! })),
  };
}

export function parcelOf(sort: string, fill: string | undefined, look: number, number: number, fills: Fills): Parcel {
  const { type, product, holds } = sortOf(sort);
  const id = `${sort}-${number + 1}`;
  const made = ((): { body: Body; carries: number; rim?: number; foot?: Piece['foot']; play?: number } => {
    if (product) {
      const { carries } = packOf(productById(product));
      return { body: bodyOf(productById(product), look, id), carries };
    }
    const container = typeOf(type!);
    const { size, handling, inside } = container;
    const { weight, balance, surface, carries } = handling!;
    const own = { weight, balance: balance * size.height };
    const floor = inside?.up ?? 0;
    const packed = fill && contentsOf(fills[fill]!);
    const goods = packed || { weight: holds ? holds.count * productById(holds.product).weight : 0, balance: own.balance - floor };
    const whole = together(own, { weight: goods.weight, balance: floor + goods.balance });
    const shape = containerShape(container, packed ? floor + packed.top : 0);
    return {
      carries,
      ...(shape.kind === 'crate' && {
        rim: shape.wall,
        ...(shape.stacks && { play: shape.stacks.play, foot: { type: type!, into: shape.stacks.into, inset: shape.wall + shape.stacks.play } }),
      }),
      body: { name: id, shape, ...whole, surface, place: { x: 0, y: 0, up: 0 }, rotation: UPRIGHT },
    };
  })();
  const { low, high } = extentsOf(shapePoints(made.body.shape));
  const size = { width: high.x - low.x, depth: high.y - low.y, height: high.up - low.up };
  return {
    ...{ sort, look, low, high, body: made.body },
    ...(fill && { fill }),
    ...(made.play !== undefined && { play: made.play }),
    piece: { id, size, weight: made.body.weight, carries: made.carries, ...(made.rim !== undefined && { rim: made.rim }), ...(made.foot && { foot: made.foot }) },
  };
}

const contents = new WeakMap<SavedFill, { weight: number; balance: number; top: number }>();

/** What is in a crate as a whole, and the height of its highest thing above the floor of the crate. Kept, because a truck has many crates that are packed the same. */
function contentsOf(fill: SavedFill): { weight: number; balance: number; top: number } {
  const known = contents.get(fill);
  if (known) return known;
  const { products, items } = fill;
  const tops = items.map(readItem).map((item) => extentsOf(cornersOf(bodyOf(productById(products[item.index]!), item.look, ''), item)).high.up);
  const found = { ...goodsIn(fill), top: Math.max(0, ...tops) };
  contents.set(fill, found);
  return found;
}

/** What parcels land on when they are pulled out of the truck. It reaches further than they roll. */
const GROUND: Barrier = { name: 'ground', surface: 'concrete', x: -8, y: -10, up: -ABOVE_GROUND - 0.1, width: 20, depth: 20, height: 0.1 };

export function truckWalls(doorClosed: boolean): Barrier[] {
  const thick = 0.1;
  const wall = (name: string, box: Box): Barrier => ({ name, surface: 'metal', ...box });
  const { x, y } = SPACE;
  return [
    { name: 'truck-floor', surface: 'wood', x: x - thick, y: y - thick, up: -thick, width: LONG + thick, depth: WIDE + 2 * thick, height: thick },
    wall('truck-front', { x: x - thick, y: y - thick, up: 0, width: thick, depth: WIDE + 2 * thick, height: TALL }),
    wall('truck-left', { x, y: y - thick, up: 0, width: LONG, depth: thick, height: TALL }),
    wall('truck-right', { x, y: -y, up: 0, width: LONG, depth: thick, height: TALL }),
    wall('truck-roof', { x: x - thick, y: y - thick, up: TALL, width: LONG + thick, depth: WIDE + 2 * thick, height: thick }),
    ...(doorClosed ? [wall('truck-door', { x: -x, y: y - thick, up: 0, width: thick, depth: WIDE + 2 * thick, height: TALL })] : []),
  ];
}
