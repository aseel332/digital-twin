import type { Box, Position } from '../../src/layout/types.ts';
import { parcelsIn, patternOf } from '../../src/parcels/parcels.ts';
import type { SavedLoad } from '../../src/parcels/types.ts';
import { seededRandom } from '../../src/random.ts';
import { typeOf } from './fill.ts';
import { anyParcel, type Fills, type Parcel, putDown, RESTS_WITHIN, saved, STEP, worldOf } from './load.ts';
import { pack, type Way } from './packing.ts';
import { type Barrier, type Body, cornersOf, Simulation, type World } from './physics.ts';
import { extentsOf } from './shapes.ts';

const { size, inside } = typeOf('platform-trolley');
/** The room for parcels, with the middle of the platform at 0, 0, 0. The handle is at the low end of y. */
const { width: WIDE, depth: LONG, height: TALL } = inside!;
const SPACE: Box = { x: -WIDE / 2, y: -LONG / 2, up: 0, width: WIDE, depth: LONG, height: TALL };
const LOOSE = { place: 0.004, turn: 0.02 } as const;
/** What someone who pushes a trolley does to its load, compared with gravity: setting off, stopping and turning. */
const PUSH = 0.15;
/** Cold parcels only fit if the light insulated box happens to go in early. A try that doesn't fit takes no time. */
const MOST_TRIES = 200;

/**
 * Loads a trolley with every parcel of a pattern, heavy ones first, and pushes
 * it around twice. The same pattern and seed always give the same load.
 */
export function loadTrolley(pattern: string, seed: number, fills: Fills): { load: SavedLoad; world: World } {
  const sorts = Object.entries(parcelsIn(patternOf(pattern))).flatMap(([sort, count]) => Array.from({ length: count }, () => sort));
  for (let attempt = 0; attempt < MOST_TRIES; attempt++) {
    const random = seededRandom(`trolley ${pattern} ${seed} ${attempt}`);
    const done = stack(`${pattern}-${seed}`, sorts.map((sort, i) => anyParcel(sort, i, random, fills)), random);
    // The second time, everything starts from where it is saved.
    if (done && staysOn(worldOf(done.world.name, done.load, fills, trolleyParts()))) return done;
  }
  throw new Error(`Nothing works for trolley "${pattern}" ${seed}`);
}

/** Puts parcels on a trolley, as many as there are. Gives nothing if they don't fit, if one falls off, or if they keep moving. */
export function stack(name: string, parcels: Parcel[], random: () => number): { load: SavedLoad; world: World } | undefined {
  // Long bundles stick out over the front, but their middle has to be on the platform.
  const room = { ...SPACE, depth: Math.max(LONG, ...parcels.map(({ piece }) => 1.6 * Math.max(piece.size.width, piece.size.depth) - LONG * 0.6)) };
  const order = parcels
    .map((parcel) => ({ parcel, order: -parcel.piece.weight * (0.8 + 0.4 * random()) }))
    .toSorted((a, b) => a.order - b.order);
  const way: Way = {
    ...{ gap: 0.006, top: TALL, support: 0.7, careful: true },
    // Low, and against the handle.
    score: ({ x, y, up, height }) => 2 * (up + height) + (y - SPACE.y) + 0.1 * (x - SPACE.x),
  };
  const places = pack(order.map(({ parcel }) => parcel.piece), room, way);
  if (places.length < parcels.length) return undefined;
  const { parcels: loaded, bodies } = putDown(parcels, places, LOOSE, random, ({ up }) => 0.002 + 0.0005 * Math.round(up / 0.2));

  const world = { name, bodies, barriers: trolleyParts(), step: STEP };
  const simulation = new Simulation(world);
  const resting = simulation.run(0.5).settle(3).run(PUSHING, pushed).settle(3).rests(RESTS_WITHIN);
  const [poses, on] = [simulation.poses(), simulation.supports()];
  simulation.close();
  const settled = { ...world, bodies: bodies.map((body, i) => ({ ...body, ...poses[i]! })) };
  if (!resting || !settled.bodies.every(isOnTrolley)) return undefined;
  return { world: settled, load: saved(loaded, { world: settled, on }) };
}

const PUSHES = [{ x: 0, y: PUSH }, { x: 0, y: -PUSH }, { x: PUSH, y: 0 }, { x: -PUSH, y: 0 }].map((pull) => ({ ...pull, seconds: 0.8 }));
const PUSHING = PUSHES.reduce((sum, { seconds }) => sum + seconds, 0);

/** Whether everything is still on a trolley after it has been pushed around. */
export function staysOn(world: World): boolean {
  const simulation = new Simulation(world).run(PUSHING, pushed);
  const poses = simulation.poses();
  simulation.close();
  return world.bodies.every((body, i) => isOnTrolley({ ...body, ...poses[i]! }));
}

/** One push after another, each of which builds up and fades away. */
function pushed(time: number): Position {
  const { x, y, seconds } = PUSHES[Math.floor(time / PUSHES[0]!.seconds)] ?? { x: 0, y: 0, seconds: 1 };
  const strength = Math.sin((Math.PI * (time % seconds)) / seconds);
  return { x: x * strength, y: y * strength, up: -1 };
}

/** Whether something still lies on the platform or on its neighbours, no higher than the handle. */
export function isOnTrolley(body: Body): boolean {
  const { low, high } = extentsOf(cornersOf(body, body));
  const middle = { x: (low.x + high.x) / 2, y: (low.y + high.y) / 2 };
  return low.up > -0.02 && high.up < TALL + 0.01 && Math.abs(middle.x) < WIDE / 2 && Math.abs(middle.y) < LONG / 2;
}

/** The parts of a trolley that parcels touch, and the floor around it. */
export function trolleyParts(): Barrier[] {
  const [thick, tube] = [0.03, inside!.y];
  return [
    // It has a rubber mat.
    { name: 'platform', surface: 'rubber', ...SPACE, up: -thick, height: thick },
    { name: 'handle', surface: 'metal', x: -WIDE / 2, y: -LONG / 2 - tube, up: 0, width: WIDE, depth: tube, height: size.height - inside!.up },
    { name: 'store-floor', surface: 'concrete', x: -2, y: -2, up: -inside!.up - 0.05, width: 4, depth: 4, height: 0.05 },
  ];
}
