import loadMujoco from '@mujoco/mujoco';
import { turnPoint } from '../../src/layout/rotation.ts';
import type { Box, Position, Rotation } from '../../src/layout/types.ts';
import { shapePoints, type Shape } from './shapes.ts';

const mujoco = await loadMujoco();

/** Something that can move. */
export interface Body {
  name: string;
  shape: Shape;
  /** In kilograms, with everything in it. */
  weight: number;
  /** Height of its balance point above its base. Hulls are the same weight all through instead. */
  balance?: number;
  friction: number;
  /** How strongly turning and rolling are slowed down, in newton metres for each radian per second. */
  damping?: number;
  place: Position;
  rotation: Rotation;
}

/** Something that never moves. */
export interface Barrier extends Box {
  name: string;
  friction: number;
}

export interface World {
  name: string;
  bodies: Body[];
  barriers: Barrier[];
  /** Seconds for each step. Smaller things need smaller steps. */
  step: number;
}

export interface Pose {
  place: Position;
  rotation: Rotation;
}

/** The base of a crate fits into the rim of the one below, so it slides far less easily than plastic on plastic. */
const CRATE_GRIP = 0.9;
/** Crates stand on their walls, so their floor stays clear of what is below. */
const FLOOR_LIFT = 0.002;
const GRAVITY = 9.81;
/**
 * How contacts are worked out. With MuJoCo's own choice, things slip 30% too
 * easily when they are pushed diagonally, and a stack that is left alone slowly
 * slides apart. This one grips the same in every direction. `impratio` is how much
 * more firmly things hold sideways than they press on each other: at 10, some
 * parcels still move by a few millimetres every second.
 */
const CONTACTS = 'cone="elliptic" impratio="100"';
/** Slower than this counts as lying still, in metres per second. */
const STILL = 0.001;
/** Things that rest move less than this many metres in this many seconds. */
const REST = { far: 0.002, seconds: 4 } as const;
const CHECK_EVERY = 0.25;
/** Of contacts that carry weight, the least that they point upwards. */
const LEAST_UP = 0.35;

/**
 * Writes a world as a MuJoCo file, which any version of MuJoCo can open.
 * MuJoCo's y axis points the other way, because the plan's y runs down the page.
 */
export function toMujoco({ name, bodies, barriers, step }: World): string {
  const meshes = new Map<string, string>();
  const meshOf = (points: Position[]): string => {
    const vertices = points.map((point) => vector(point)).join('  ');
    if (!meshes.has(vertices)) meshes.set(vertices, `hull-${meshes.size + 1}`);
    return meshes.get(vertices)!;
  };
  const drawn = bodies.map((body) => bodyText(body, meshOf));
  return [
    `<mujoco model="${name}">`,
    `  <option timestep="${step}" integrator="implicitfast" ${CONTACTS}/>`,
    '  <size memory="64M"/>',
    '  <visual><headlight ambient="0.4 0.4 0.4"/></visual>',
    '  <asset>',
    ...[...meshes].map(([vertices, mesh]) => `    <mesh name="${mesh}" vertex="${vertices}"/>`),
    '  </asset>',
    '  <worldbody>',
    ...barriers.map((barrier) => `    ${boxText(barrier, `name="${barrier.name}" friction="${barrier.friction}" priority="1" rgba="0.7 0.7 0.72 0.3"`)}`),
    ...drawn,
    '  </worldbody>',
    '</mujoco>',
    '',
  ].join('\n');
}

function bodyText({ name, shape, weight, balance, friction, damping, place, rotation }: Body, meshOf: (points: Position[]) => string): string {
  const { x, y, up, w } = rotation;
  // What touches a crate's rim keeps its own grip. Only other crates catch on it.
  const grip = shape.kind === 'crate' ? `friction="${CRATE_GRIP}" rgba="0.14 0.34 0.78 1"` : `friction="${friction}" priority="1"`;
  const parts = ((): string[] => {
    if (shape.kind === 'hull') return [`<geom type="mesh" mesh="${meshOf(shape.points)}" mass="${rounded(weight)}" ${grip}/>`];
    const { width, depth, height } = shape.size;
    const inertia = `<inertial pos="0 0 ${rounded(balance ?? height / 2)}" mass="${rounded(weight)}" diaginertia="${[
      depth ** 2 + height ** 2,
      width ** 2 + height ** 2,
      width ** 2 + depth ** 2,
    ].map((sum) => rounded((weight * sum) / 12)).join(' ')}"/>`;
    const whole = { x: -width / 2, y: -depth / 2, up: 0, width, depth, height };
    if (shape.kind === 'box') return [inertia, boxText(whole, grip)];
    const { wall, goods } = shape;
    const between = { y: whole.y + wall, depth: depth - 2 * wall };
    return [
      inertia,
      boxText({ ...whole, depth: wall }, grip),
      boxText({ ...whole, y: -whole.y - wall, depth: wall }, grip),
      boxText({ ...whole, ...between, width: wall }, grip),
      boxText({ ...whole, ...between, x: -whole.x - wall, width: wall }, grip),
      boxText({ ...whole, ...between, x: whole.x + wall, width: width - 2 * wall, up: FLOOR_LIFT, height: Math.max(shape.floor, goods) - FLOOR_LIFT }, grip),
    ];
  })();
  return [
    `    <body name="${name}" pos="${vector(place)}" quat="${[w, x, -y, up].map(rounded).join(' ')}">`,
    damping ? `      <joint type="free" damping="${damping}"/>` : '      <freejoint/>',
    ...parts.map((part) => `      ${part}`),
    '    </body>',
  ].join('\n');
}

function boxText({ x, y, up, width, depth, height }: Box, look: string): string {
  const middle = { x: x + width / 2, y: y + depth / 2, up: up + height / 2 };
  return `<geom type="box" pos="${vector(middle)}" size="${[width / 2, depth / 2, height / 2].map(rounded).join(' ')}" ${look}/>`;
}

function vector({ x, y, up }: Position): string {
  return [x, -y, up].map(rounded).join(' ');
}

function rounded(value: number): number {
  return Number(value.toFixed(5)) || 0;
}

/** Runs a world. Call `close` afterwards, because MuJoCo's memory is not cleaned up by itself. */
export class Simulation {
  readonly #bodies: Body[];
  readonly #model;
  readonly #data;
  readonly #step: number;
  /** Which body each part belongs to. Copied, because MuJoCo's own list moves when its memory grows. */
  readonly #owners: number[];

  constructor(world: World) {
    this.#bodies = world.bodies;
    this.#step = world.step;
    const model = mujoco.MjModel.from_xml_string(toMujoco(world));
    if (!model) throw new Error(`MuJoCo can't read "${world.name}"`);
    this.#model = model;
    this.#data = new mujoco.MjData(model);
    this.#owners = Array.from(model.geom_bodyid as Int32Array);
  }

  /** `pull` is the direction and strength of gravity, compared with standing still. It changes when a truck brakes or turns. */
  run(seconds: number, pull: (time: number) => Position = () => ({ x: 0, y: 0, up: -1 })): this {
    const steps = Math.round(seconds / this.#step);
    for (let i = 0; i < steps; i++) {
      const { x, y, up } = pull(i * this.#step);
      this.#model.opt.gravity.set([x * GRAVITY, -y * GRAVITY, up * GRAVITY]);
      mujoco.mj_step(this.#model, this.#data);
    }
    return this;
  }

  /** Takes away all speed, as if everything were held for a moment. */
  calm(): this {
    this.#data.qvel.fill(0);
    return this;
  }

  poses(): Pose[] {
    const { qpos } = this.#data;
    return this.#bodies.map((_, i) => {
      const [x, y, up, w, turnX, turnY, turnUp] = qpos.slice(i * 7, i * 7 + 7) as [number, number, number, number, number, number, number];
      return { place: { x, y: -y, up }, rotation: { x: turnX, y: -turnY, up: turnUp, w } };
    });
  }

  /** Runs until almost everything lies still, or for as long as `most` seconds. */
  settle(most: number): this {
    for (let time = 0; time < most && this.speed() > STILL; time += CHECK_EVERY) this.run(CHECK_EVERY);
    return this;
  }

  /** Runs until everything rests, without any exceptions. Returns whether that happened within `most` seconds. */
  rests(most: number): boolean {
    for (let time = 0; time < most; time += REST.seconds) {
      const before = this.poses();
      const after = this.run(REST.seconds).poses();
      if (after.every(({ place: { x, y, up } }, i) => Math.hypot(x - before[i]!.place.x, y - before[i]!.place.y, up - before[i]!.place.up) < REST.far)) return true;
    }
    return false;
  }

  /** The speed that 19 out of 20 bodies stay below, in metres per second. One loose potato can roll on for ages. */
  speed(): number {
    const { qvel } = this.#data;
    const speeds = this.#bodies.map((_, i) => Math.hypot(qvel[i * 6], qvel[i * 6 + 1], qvel[i * 6 + 2]));
    return speeds.sort((a, b) => a - b)[Math.floor((speeds.length - 1) * 0.95)] ?? 0;
  }

  /** The bodies that each body rests on, by their place in the list. */
  supports(): number[][] {
    const on = this.#bodies.map(() => new Set<number>());
    const { contact, ncon } = this.#data;
    for (let i = 0; i < ncon; i++) {
      const { geom1, geom2, frame } = contact.get(i)!;
      // Body 0 is the world. The contact points from the first body to the second.
      const [first, second] = [this.#owners[geom1]! - 1, this.#owners[geom2]! - 1];
      const up = frame[2] as number;
      if (first < 0 || second < 0 || Math.abs(up) < LEAST_UP) continue;
      const [above, below] = up > 0 ? [second, first] : [first, second];
      // Two things that lean on each other don't both rest on the other.
      if (!on[below]!.has(above)) on[above]!.add(below);
    }
    return on.map((each) => [...each].sort((a, b) => a - b));
  }

  close(): void {
    this.#data.delete();
    this.#model.delete();
  }
}

/** The corners of a body where it is now. */
export function cornersOf({ shape }: Body, { place, rotation }: Pose): Position[] {
  return shapePoints(shape).map((point) => {
    const { x, y, up } = turnPoint(rotation, point);
    return { x: x + place.x, y: y + place.y, up: up + place.up };
  });
}
