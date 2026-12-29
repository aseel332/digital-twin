import { seededRandom } from '../random.ts';
import type { Box, Facing, Layout, Position } from './types.ts';

// The street in front of the store and the lane behind it, as far as people can see them from the store's own ground. Nobody can walk there.

export interface StreetPart extends Box {
  colour: string;
}

/** The name above a shop. `x`, `y` and `up` are its middle. */
export interface Board extends Position {
  facing: Facing;
  width: number;
  height: number;
  shop: (typeof SHOPS)[number];
}

export interface Street {
  parts: StreetPart[];
  boards: Board[];
  /** Black water tanks on the roofs, by the middle of their base. */
  tanks: (Position & { radius: number; height: number })[];
  /** The middle of each crown, on top of a trunk. */
  trees: (Position & { radius: number })[];
  /** Cables between two poles, that hang down in the middle. */
  cables: { from: Position; to: Position; sag: number }[];
}

/** Shops that are found in every street, without the names of real ones. */
export const SHOPS = [
  { title: 'MEDICAL STORE', local: 'मेडिकल स्टोर', colour: '#1c6b38' },
  { title: 'MOBILE REPAIR', local: 'मोबाइल रिपेयर', colour: '#1f4e8c' },
  { title: 'TEA AND SNACKS', local: 'चाय नाश्ता', colour: '#b3261e' },
  { title: 'TAILOR', local: 'दर्ज़ी', colour: '#6b2f7a' },
  { title: 'HARDWARE AND PAINTS', local: 'हार्डवेयर और पेंट', colour: '#d9a21b' },
  { title: 'STATIONERY', local: 'स्टेशनरी', colour: '#d9691e' },
] as const;

/** Distances from the front of the store to the edge of the road, across it, and to the houses on the other side. */
const ACROSS = { kerb: 0.15, road: 6.4, path: 1.9 } as const;
/** How far the street goes on past the store, in both directions. */
const LENGTH = 42;
/** The lane behind the store, where trucks come from: how wide it is, and how far it goes on past the store. */
const BACK_LANE = { width: 4.4, length: 16 } as const;
const BOUNDARY = { thickness: 0.15, height: 2.5, colour: '#a39c8d' } as const;
const DROP = { path: 0.02, road: 0.14 } as const;
const HOUSE = { least: 5.6, most: 9.5, depth: 7, ground: 3.3, floor: 3, step: 0.35 } as const;
/** The outer walls of the store, and the space between it and the house on its left. On its right is a lane to the truck. */
const STORE = { wall: 0.2, gap: 0.6 } as const;
/** Paint that has seen a few monsoons. */
const WALLS = ['#b5a47f', '#a8938a', '#98a493', '#abaca6', '#a3885f', '#919ca6', '#b0946f'];
/** Things in the shops, in the shade. */
const GOODS = ['#6e2a26', '#80682a', '#2f5a3a', '#2d4468', '#8a8880', '#7a4727'];

export function streetOf({ size, site }: Layout): Street {
  const street: Street = { parts: [], boards: [], tanks: [], trees: [], cables: [] };
  const front = size.width + STORE.wall;
  const [edge, laneEnd] = [site.x + site.width, site.y + site.depth];
  const [start, end] = [-LENGTH, size.depth + LENGTH];
  const [road, farKerb] = [edge + ACROSS.kerb, edge + ACROSS.kerb + ACROSS.road];
  const houses = farKerb + ACROSS.kerb + ACROSS.path;

  const strip = (x: number, to: number, top: number, colour: string, from = start, until = end): void => {
    street.parts.push({ x, y: from, width: to - x, depth: until - from, up: -0.3, height: 0.3 + top, colour });
  };
  strip(road, farKerb, -DROP.road, '#4b4c4e');
  strip(edge, road, -DROP.path, '#b9b6ab');
  strip(farKerb, farKerb + ACROSS.kerb, -DROP.path, '#b9b6ab');
  strip(farKerb + ACROSS.kerb, houses, -DROP.path, '#9a948a');
  // The ground in front of the store belongs to the building. This is what lies on either side of it.
  strip(front, edge, -DROP.path, '#8b877e', start, site.y);
  strip(front, edge, -DROP.path, '#8b877e', laneEnd, end);

  const random = seededRandom('street');
  const middle = (road + farKerb) / 2;
  for (let y = start; y < end; y += 4.5) street.parts.push(flat(middle - 0.06, y, 0.12, 2, '#cfcdc4'));
  // Patches where someone dug up the road and closed it again.
  for (let i = 0; i < 26; i++) {
    const [wide, long] = [0.5 + random() * 1.4, 0.6 + random() * 2.6];
    street.parts.push(flat(road + random() * (ACROSS.road - wide), start + random() * (end - start), wide, long, random() < 0.6 ? '#404143' : '#58585a'));
  }

  rowOfHouses(street, random, houses, 'left', start, end);
  rowOfHouses(street, random, size.width, 'right', start, -STORE.gap);
  rowOfHouses(street, random, size.width, 'right', laneEnd, end);
  // The road bends at both ends, so the last thing in sight is a wall.
  for (const y of [start - 1, end]) street.parts.push({ x: front - 8, y, width: houses - front + 16, depth: 1, up: -0.3, height: 8, colour: '#b9b3a6' });

  behindTheStore(street, { size, site });

  const poles = Array.from({ length: 5 }, (_, i): Position => ({ x: farKerb + 0.5, y: start + 9 + i * 19, up: 7.4 }));
  for (const { x, y, up } of poles) {
    street.parts.push({ x: x - 0.09, y: y - 0.09, width: 0.18, depth: 0.18, up: 0, height: up, colour: '#9b9a94' });
    street.parts.push({ x: x - 0.55, y: y - 0.05, width: 1.1, depth: 0.1, up: up - 0.5, height: 0.1, colour: '#5c5d5f' });
  }
  poles.slice(1).forEach((to, i) => {
    for (const [shift, lower, sag] of [[-0.5, 0.35, 0.7], [0, 0.35, 0.85], [0.5, 0.35, 0.65], [0.1, 1.3, 1.1]] as const) {
      const hung = ({ x, y, up }: Position): Position => ({ x: x + shift, y, up: up - lower });
      street.cables.push({ from: hung(poles[i]!), to: hung(to), sag });
    }
  });
  for (const y of [-7.5, 4.2, 20.5]) {
    const x = farKerb + 0.75;
    street.parts.push({ x: x - 0.12, y: y - 0.12, width: 0.24, depth: 0.24, up: 0, height: 3, colour: '#5d4a38' });
    for (let i = 0; i < 6; i++) {
      street.trees.push({ x: x + (random() - 0.5) * 1.5, y: y + (random() - 0.5) * 2.2, up: 3.4 + random() * 1.5, radius: 0.8 + random() * 0.5 });
    }
  }
  return street;
}

/** A lane between the backs of houses, and the walls between the store's ground and that of its neighbours. */
function behindTheStore(street: Street, { size, site }: Pick<Layout, 'size' | 'site'>): void {
  const random = seededRandom('back lane');
  const [near, far] = [site.x, site.x - BACK_LANE.width];
  const siteEnd = site.y + site.depth;
  const [start, end] = [site.y - BACK_LANE.length, siteEnd + BACK_LANE.length];
  street.parts.push({ x: far, y: start, width: near - far, depth: end - start, up: -0.3, height: 0.3 - DROP.path, colour: '#6a6761' });
  for (let i = 0; i < 9; i++) {
    const [wide, long] = [0.5 + random() * 1.2, 0.6 + random() * 2];
    street.parts.push({ ...flat(far + random() * (near - far - wide), start + random() * (end - start - long), wide, long, random() < 0.5 ? '#5d5b56' : '#75726b'), up: -DROP.path });
  }
  rowOfHouses(street, random, far, 'right', start, end, 'homes');
  rowOfHouses(street, random, near, 'left', start, site.y, 'homes');
  rowOfHouses(street, random, near, 'left', siteEnd, end, 'homes');
  // The sides of the houses next to the yard. Every house has at least one floor above the ground.
  for (const x of [near + 1.2, near + 4.4]) {
    sideWindow(street, x, site.y, 1);
    sideWindow(street, x, siteEnd, -1);
  }
  for (const y of [start - 1, end]) street.parts.push({ x: far - HOUSE.depth, y, width: near - far + 2 * HOUSE.depth, depth: 1, up: -0.3, height: 7, colour: '#b9b3a6' });

  const { thickness, height, colour } = BOUNDARY;
  const [from, to] = [near + HOUSE.depth, size.width - HOUSE.depth];
  for (const y of [site.y - thickness, siteEnd]) {
    street.parts.push({ x: from, y, width: to - from, depth: thickness, up: -0.3, height: 0.3 + height, colour });
    for (let x = from; x < to - 0.3; x += 2.9) street.parts.push({ x, y: y - 0.04, width: 0.3, depth: thickness + 0.08, up: height, height: 0.08, colour: '#8f887a' });
  }
}

/** A small window on the side of a house, whose wall is at `wall` and looks `towards` higher or lower y. */
function sideWindow({ parts }: Street, x: number, wall: number, towards: 1 | -1): void {
  const add = (from: number, width: number, up: number, height: number, ahead: number, colour: string): void => {
    parts.push({ x: x + from, y: towards > 0 ? wall : wall - ahead, width, depth: ahead, up: HOUSE.ground + up, height, colour });
  };
  add(0, 0.95, 1.05, 1.15, 0.03, '#e8e6e0');
  add(0.06, 0.83, 1.11, 1.03, 0.045, '#39454f');
  add(-0.12, 1.19, 2.3, 0.08, 0.4, '#cfccc2');
}

/** The part of the house next to the store that stands on its site: nobody can walk through it. */
export function neighbour({ size, site }: Layout): Box {
  return { x: size.width - HOUSE.depth, y: site.y, up: 0, width: HOUSE.depth + HOUSE.step, depth: -STORE.gap - site.y, height: HOUSE.ground };
}

function flat(x: number, y: number, width: number, depth: number, colour: string): StreetPart {
  return { x, y, width, depth, up: -DROP.road, height: 0.004, colour };
}

/** Houses side by side, with shops or homes on the ground floor. `line` is where their fronts are. */
function rowOfHouses(street: Street, random: () => number, line: number, facing: 'left' | 'right', from: number, to: number, below: 'shops' | 'homes' = 'shops'): void {
  const towards = facing === 'left' ? -1 : 1;
  let last: string | undefined;
  let shop: Board['shop'] | undefined;
  for (let y = from; to - y > 0.5; ) {
    const rest = to - y;
    const wide = rest < HOUSE.most + HOUSE.least ? (rest > HOUSE.most ? rest / 2 : rest) : HOUSE.least + random() * (HOUSE.most - HOUSE.least);
    const colours = WALLS.filter((colour) => colour !== last);
    last = colours[Math.floor(random() * colours.length)]!;
    /** A box on the front of the house: along the street, up, and from how far behind the wall to how far in front of it. */
    const add = (along: number, long: number, up: number, height: number, behind: number, ahead: number, colour: string): void => {
      const [a, b] = [line - towards * behind, line + towards * ahead];
      street.parts.push({ x: Math.min(a, b), y: y + along, width: Math.abs(b - a), depth: long, up, height, colour });
    };
    const top = upperFloors(add, wide, last, random);
    street.tanks.push({ x: line - towards * 2, y: y + wide * (0.25 + 0.5 * random()), up: top, radius: 0.55, height: 1.2 });
    if (below === 'homes') groundHomes(add, wide, last, random);
    else groundShops(add, wide, last, random, (along, long) => {
      const others = SHOPS.filter((each) => each !== shop);
      shop = others[Math.floor(random() * others.length)]!;
      street.boards.push({ x: line + towards * 0.2, y: y + along + long / 2, up: 2.95, facing, width: long, height: 0.62, shop });
    });
    y += wide;
  }
}

type Add = (along: number, long: number, up: number, height: number, behind: number, ahead: number, colour: string) => void;

/** Everything above the ground floor. Returns the height of the roof. */
function upperFloors(add: Add, wide: number, colour: string, random: () => number): number {
  const floors = 1 + Math.floor(random() * 3);
  const top = HOUSE.ground + floors * HOUSE.floor;
  add(0, wide, 2.6, top - 2.6, HOUSE.depth, 0, colour);
  add(0, wide, top, 0.9, 0.15, 0, colour);
  const windows = Math.max(1, Math.round(wide / 2.7));
  for (let floor = 0; floor < floors; floor++) {
    const up = HOUSE.ground + floor * HOUSE.floor;
    add(0, wide, up - 0.06, 0.12, 0, 0.1, '#cfccc2');
    for (let i = 0; i < windows; i++) {
      const along = ((i + 0.5) * wide) / windows - 0.65;
      if (random() < 0.3) balcony(add, along - 0.3, up);
      windowAt(add, along, up);
      if (random() < 0.3) add(along + 1.42, 0.8, up + 0.4, 0.55, 0, 0.34, '#dedfdc');
    }
  }
  return top;
}

function windowAt(add: Add, along: number, up: number): void {
  add(along, 1.3, up + 0.95, 1.35, 0, 0.03, '#e8e6e0');
  for (const pane of [0.06, 0.68]) add(along + pane, 0.56, up + 1.01, 1.23, 0, 0.045, '#39454f');
  // A slab above each window keeps out the sun and the rain.
  add(along - 0.15, 1.6, up + 2.38, 0.09, 0, 0.5, '#cfccc2');
}

/** The back of a row of homes: a wall with doors, and windows behind bars. */
function groundHomes(add: Add, wide: number, colour: string, random: () => number): void {
  add(0, wide, -0.02, 2.62, HOUSE.depth, 0, colour);
  add(0, wide, -0.02, 0.6, 0, 0.02, '#7d766b');
  const places = Math.max(2, Math.round(wide / 2.7));
  const door = Math.floor(random() * places);
  for (let i = 0; i < places; i++) {
    const along = ((i + 0.5) * wide) / places - 0.65;
    if (i !== door) {
      windowAt(add, along, -0.05);
      for (let bar = 0.1; bar < 1.25; bar += 0.13) add(along + bar, 0.02, 0.92, 1.3, -0.05, 0.075, '#54585c');
      continue;
    }
    add(along + 0.05, 1.2, -0.02, 0.14, 0, 0.32, '#8f8a80');
    add(along + 0.15, 1, 0.12, 2.15, 0, 0.03, '#cfccc2');
    add(along + 0.21, 0.88, 0.12, 2.09, 0, 0.045, ['#5a4632', '#3f5a52', '#6e2a26'][Math.floor(random() * 3)]!);
  }
}

function groundShops(add: Add, wide: number, colour: string, random: () => number, board: (along: number, long: number) => void): void {
  // The walls between the shops, which are as deep as the house.
  const shops = Math.max(1, Math.round(wide / 3.1));
  const [pillar, bay] = [0.3, wide / shops];
  for (let i = 0; i <= shops; i++) add(Math.min(Math.max(0, i * bay - pillar / 2), wide - pillar), pillar, -0.02, 2.62, HOUSE.depth, 0, colour);
  for (let i = 0; i < shops; i++) {
    const [along, long] = [i * bay + pillar / 2, bay - pillar];
    add(along, long, -0.02, 0.18, 1.5, HOUSE.step, '#8f8a80');
    if (random() < 0.42) closedShop(add, along, long);
    else openShop(add, along, long, random);
    board(along + 0.05, long - 0.1);
    add(along, long, 2.62, 0.68, 0, 0.18, '#6d7074');
  }
}

function closedShop(add: Add, along: number, long: number): void {
  add(along, long, 0.16, 2.46, 0.2, -0.1, '#8e959b');
  for (let up = 0.3; up < 2.55; up += 0.16) add(along, long, up, 0.025, 0.1, -0.08, '#70777d');
}

function openShop(add: Add, along: number, long: number, random: () => number): void {
  add(along, long, 0.16, 2.46, 2.2, -2.1, '#3a352d');
  add(along, long, 0.16, 0.02, 2.1, 0, '#8d877b');
  for (let shelf = 0; shelf < 4; shelf++) {
    const up = 0.55 + shelf * 0.5;
    add(along, long, up, 0.04, 2.1, -1.75, '#5b503f');
    for (let place = 0.08; place < long - 0.4; place += 0.34) add(along + place, 0.28, up + 0.04, 0.2 + random() * 0.14, 2.05, -1.8, GOODS[Math.floor(random() * GOODS.length)]!);
  }
  add(along + 0.1, long * 0.55, 0.16, 0.95, 0.75, -0.3, '#7a6344');
}

function balcony(add: Add, along: number, up: number): void {
  add(along, 1.9, up - 0.02, 0.12, 0, 0.9, '#cfccc2');
  add(along, 1.9, up + 1, 0.05, -0.85, 0.9, '#54585c');
  for (let post = 0; post < 10; post++) add(along + post * 0.205, 0.03, up + 0.1, 0.9, -0.86, 0.89, '#54585c');
}
