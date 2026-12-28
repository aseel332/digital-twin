import { STORE_LAYOUT } from '../../src/layout/store-layout.ts';
import { combined, crooked, turnedBy, turnPoint, UPRIGHT } from '../../src/layout/rotation.ts';
import type { Box, ObjectType, Position, Rotation, Size } from '../../src/layout/types.ts';
import { mixOf } from '../../src/parcels/parcels.ts';
import { readItem, writeItem } from '../../src/parcels/saved.ts';
import type { SavedFill } from '../../src/parcels/types.ts';
import { flatPacketsOf, packOf, productById, PRODUCTS } from '../../src/products/catalogue.ts';
import type { Product } from '../../src/products/types.ts';
import { seededRandom } from '../../src/random.ts';
import { pack, type Piece } from './packing.ts';
import { type Barrier, type Body, cornersOf, type Pose, Simulation, type World } from './physics.ts';
import { extentsOf, productShape, shapePoints } from './shapes.ts';

/** The most that one person should lift often, in kilograms, without the crate itself. */
const HEAVIEST = 16;
/** The most of a crate that can be filled, because things never fit together exactly. */
const FULLEST = 0.8;
/** Everything stays this far below the rim, so that the next crate can stand on top. */
const BELOW_RIM = 0.004;
/** How much taller than the crate its walls are while it is being filled, with care or in a jumble. */
const FUNNEL = { packed: 0.5, jumbled: 3.2 } as const;
const STEP = 0.002;
/** People aren't exact: how far things are from their best place, in metres and radians. */
const LOOSE = { place: 0.004, turn: 0.07 } as const;
/** How much bigger or smaller loose pieces are than usual. */
const PIECE_SIZES = { from: 0.9, to: 1.12 } as const;
/** Loose pieces don't roll far, because they are never perfectly round. */
const ROLLING = 0.001;
const LYING: Rotation = { x: -Math.SQRT1_2, y: 0, up: 0, w: Math.SQRT1_2 };

interface Item {
  product: Product;
  look: number;
  body: Body;
}

/**
 * Packs a crate or box with a mix of products, and lets them settle under
 * gravity. The same mix, type and number always give the same crate.
 */
export function fillCrate(mix: string, type: ObjectType, number: number): { fill: SavedFill; world: World } {
  const random = seededRandom(`${mix} ${number}`);
  const { jumbled } = mixOf(mix);
  const funnel = jumbled ? FUNNEL.jumbled : FUNNEL.packed;
  const walls = wallsOf(type, funnel);
  const { width, depth, height } = type.inside!;
  const items = choose(mix, width * depth * height * FULLEST, random);
  const space = { x: -width / 2, y: -depth / 2, up: 0, width, depth, height: height + FUNNEL.packed };

  let kept = jumbled ? toss(shuffled(items, random), space, random) : place(items, space, random);
  for (let round = 0; ; round++) {
    const world = { name: `${mix}-${number}`, bodies: kept.map(({ body }) => body), barriers: walls, step: STEP };
    const simulation = new Simulation(world);
    simulation.run(round === 0 ? 1.2 : 0.4).settle(3);
    const [poses, on] = [simulation.poses(), simulation.supports()];
    simulation.close();
    const tooHigh = poses.map((pose, i) => Math.max(...cornersOf(kept[i]!.body, pose).map(({ up }) => up)) > height - BELOW_RIM);
    const settled = kept.map((item, i) => ({ ...item, body: { ...item.body, ...poses[i]! } }));
    if (!tooHigh.includes(true)) {
      const products = [...new Set(kept.map(({ product }) => product.id))];
      return {
        world: { ...world, bodies: settled.map(({ body }) => body) },
        fill: {
          ...{ mix, products },
          items: settled.map(({ product, look, body: { place, rotation } }, i) => writeItem({ index: products.indexOf(product.id), look, place, rotation, on: on[i]! })),
        },
      };
    }
    // Whoever packs it takes out what sticks out, and the rest settles again.
    kept = settled.filter((_, i) => !tooHigh[i]);
  }
}

/** A packed crate that can be moved, standing on a floor, with every item loose in it. */
export function crateWorld(name: string, type: ObjectType, { products, items }: SavedFill): World {
  const { size, inside, handling } = type;
  const lift = inside!.up;
  return {
    name,
    step: STEP,
    barriers: [{ name: 'floor', friction: 0.6, x: -1.5, y: -1.5, up: -0.05, width: 3, depth: 3, height: 0.05 }],
    bodies: [
      {
        ...{ name: 'crate', weight: handling!.weight, balance: size.height * handling!.balance, friction: handling!.friction },
        shape: { kind: 'crate', size, wall: inside!.x, floor: lift, goods: 0 },
        ...{ place: { x: 0, y: 0, up: 0 }, rotation: UPRIGHT },
      },
      ...items.map(readItem).map(({ index, look, place, rotation }, i) => ({
        ...bodyOf(productById(products[index]!), look, `${products[index]!}-${i + 1}`),
        ...{ place: { ...place, up: place.up + lift }, rotation },
      })),
    ],
  };
}

/** Some of the products in a mix, heaviest first. `room` is how much they may take up, in cubic metres. */
function choose(name: string, room: number, random: () => number): { product: Product; look: number }[] {
  const { categories, pack: wanted, products: kinds, units } = mixOf(name);
  const all = PRODUCTS.filter((product) => {
    const { shape } = packOf(product);
    const suits = categories.includes(product.category) && (!wanted || product.pack === wanted);
    return suits && !['case', 'water-jar'].includes(shape) && product.weight < 6 && (name !== 'vegetables' || product.pack === 'loose-firm');
  });
  const chosen = shuffled(all, random).slice(0, kinds);
  if (chosen.length === 0) throw new Error(`There is nothing to pack in "${name}"`);
  const packets = (product: Product): number => flatPacketsOf(product).length;
  let [weight, volume] = [0, 0];
  return chosen
    .flatMap((product) =>
      Array.from({ length: units }, () => {
        const { shape } = packOf(product);
        const look =
          shape === 'packet' ? Math.floor(random() * packets(product))
          : shape === 'produce' ? PIECE_SIZES.from + (PIECE_SIZES.to - PIECE_SIZES.from) * random()
          : 0;
        return { product, look };
      }),
    )
    // Counted in a mixed order, so that no product is left out for being last.
    .map((item, i) => ({ item, turn: (i % units) + random() }))
    .toSorted((a, b) => a.turn - b.turn)
    .filter(({ item: { product, look } }) => {
      const scale = packOf(product).shape === 'produce' ? look ** 3 : 1;
      const [own, takes] = [product.weight * scale, product.size.width * product.size.depth * product.size.height * scale];
      if (weight + own > HEAVIEST || volume + takes > room) return false;
      [weight, volume] = [weight + own, volume + takes];
      return true;
    })
    .map(({ item }) => item)
    .toSorted((a, b) => b.product.weight * (0.8 + 0.4 * random()) - a.product.weight);
}

/** Puts everything in a tidy starting place, from which it settles. */
function place(items: { product: Product; look: number }[], space: Box, random: () => number): Item[] {
  const pieces = new Map<string, { product: Product; look: number; lying: boolean; low: Position; high: Position }>();
  const list = items.map(({ product, look }, i): Piece => {
    const shape = productShape(product, look);
    // Whatever is too tall for the crate lies down.
    const stands = !['packet', 'produce'].includes(packOf(product).shape);
    const lying = stands && product.size.height > space.height - FUNNEL.packed - BELOW_RIM;
    const { low, high } = extentsOf(shapePoints(shape).map((point) => (lying ? turnPoint(LYING, point) : point)));
    pieces.set(String(i), { product, look, lying, low, high });
    const size: Size = { width: high.x - low.x, depth: high.y - low.y, height: high.up - low.up };
    return { id: String(i), size, weight: product.weight, carries: packOf(product).carries };
  });
  const way = { gap: 0.003, top: space.height, support: 0.3, careful: false, score: ({ up, height, x, y }: Box) => up + height * 0.5 + (x - space.x) * 0.03 + (y - space.y) * 0.02 };
  return pack(list, space, way).map(({ piece, box, sideways }, i) => {
    const { product, look, lying, low, high } = pieces.get(piece.id)!;
    const nudge = (by: number): number => (random() * 2 - 1) * by;
    const turn = (sideways ? Math.PI / 2 : 0) + (random() < 0.5 ? Math.PI : 0) + nudge(LOOSE.turn);
    const rotation = combined(turnedBy(UPRIGHT, turn), lying ? LYING : UPRIGHT);
    // The middle of the piece goes to the middle of its place.
    const middle = turnPoint(turnedBy(UPRIGHT, turn), { x: (low.x + high.x) / 2, y: (low.y + high.y) / 2, up: low.up });
    return {
      product,
      look,
      body: {
        ...bodyOf(product, look, `${product.id}-${i + 1}`),
        rotation,
        place: {
          x: box.x + box.width / 2 - middle.x + nudge(LOOSE.place),
          y: box.y + box.depth / 2 - middle.y + nudge(LOOSE.place),
          // Each layer starts a little higher, so that nothing starts inside something else.
          up: box.up * 1.12 + 0.004 - middle.up,
        },
      },
    };
  });
}

/** Holds everything above the crate, one thing over the other and at any angle, to be let go. */
function toss(items: { product: Product; look: number }[], { width, depth }: Box, random: () => number): Item[] {
  let next = 0.02;
  return items.map(({ product, look }, i) => {
    const body = bodyOf(product, look, `${product.id}-${i + 1}`);
    // Long things that are tipped too far would get stuck between the walls.
    const lying = random() < 0.6 || product.size.height > depth * 0.4 ? LYING : UPRIGHT;
    const rotation = combined(turnedBy(UPRIGHT, random() * 2 * Math.PI), combined(crooked((random() - 0.5) * 0.7, 0), lying));
    const { low, high } = extentsOf(shapePoints(body.shape).map((point) => turnPoint(rotation, point)));
    const within = (room: number, from: number, to: number): number => {
      const free = Math.max(0, room - (to - from) - 0.02);
      return -(from + to) / 2 + (random() - 0.5) * free;
    };
    const place = { x: within(width, low.x, high.x), y: within(depth, low.y, high.y), up: next - low.up };
    next += high.up - low.up + 0.01;
    return { product, look, body: { ...body, rotation, place } };
  });
}

export function bodyOf(product: Product, look: number, name: string): Body & Pose {
  const { friction, balance, shape } = packOf(product);
  const produce = shape === 'produce';
  const solid = productShape(product, look);
  return {
    ...{ name, friction, shape: solid, place: { x: 0, y: 0, up: 0 }, rotation: UPRIGHT },
    weight: produce ? product.weight * look ** 3 : product.weight,
    ...(solid.kind === 'box' && { balance: product.size.height * balance }),
    ...(produce && { damping: ROLLING }),
  };
}

/** The floor and four walls around the inside of a container, with its floor at height 0. */
function wallsOf({ inside }: ObjectType, funnel: number): Barrier[] {
  const { width, depth, height } = inside!;
  const thick = 0.05;
  const [x, y, tall] = [-width / 2, -depth / 2, height + funnel];
  const wall = (name: string, box: Box): Barrier => ({ name, friction: 0.3, ...box });
  return [
    wall('floor', { x: x - thick, y: y - thick, up: -thick, width: width + 2 * thick, depth: depth + 2 * thick, height: thick }),
    wall('left', { x: x - thick, y: y - thick, up: 0, width: thick, depth: depth + 2 * thick, height: tall }),
    wall('right', { x: -x, y: y - thick, up: 0, width: thick, depth: depth + 2 * thick, height: tall }),
    wall('back', { x, y: y - thick, up: 0, width, depth: thick, height: tall }),
    wall('front', { x, y: -y, up: 0, width, depth: thick, height: tall }),
  ];
}

export function shuffled<T>(list: readonly T[], random: () => number): T[] {
  return list.map((item) => ({ item, order: random() })).toSorted((a, b) => a.order - b.order).map(({ item }) => item);
}

export function typeOf(name: string): ObjectType {
  const type = STORE_LAYOUT.types[name];
  if (!type) throw new Error(`There is no type "${name}" in data/layout.json`);
  return type;
}
