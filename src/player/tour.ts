import data from '../../data/tour.json' with { type: 'json' };
import type { Position } from '../layout/types.ts';
import type { Point } from './collide.ts';
import type { FindRoute } from './route.ts';
import { EYE_HEIGHT } from './viewpoint.ts';
import { WALK_SPEED } from './walk.ts';

/** A place where the guided tour stands still and tells something. */
export interface TourStop {
  id: string;
  title: string;
  text: string;
  /** Where to stand. */
  at: Point;
  look: Position;
}

/** The way that the goods take, from the truck to the riders. */
export const TOUR: TourStop[] = data;

/** Metres per second, for every second. */
const SPEEDING_UP = 1.2;
/** How quickly the view turns to where it should look, and the most it turns in a second. */
const TURNING = { response: 2.6, most: 1.7 } as const;
/** Walkers look this far ahead, and turn to the next stop when they are this close to it. */
const LOOK_AHEAD = 2;
const LOOK_EARLY = 1.6;
/** People read about three words in a second. */
const READING = { words: 3, least: 4 } as const;
/** Where there is no way on foot, the picture goes dark and light again in this many seconds. */
const CUT = 1.4;
/** Longest step in seconds, so a stalled tab doesn't cause a jump. */
const MAX_STEP = 0.1;

type Phase =
  | { kind: 'standing'; left: number }
  | { kind: 'walking'; route: Point[]; length: number; gone: number; speed: number }
  | { kind: 'cut'; gone: number };

/** Walks from stop to stop by itself, like a person who shows someone around. */
export class Tour {
  position: Point;
  /** The direction looked in, in radians: 0 looks up the floor plan and positive turns left, as in Three.js. */
  yaw = 0;
  /** Positive looks up. */
  pitch = 0;
  paused = false;
  private readonly stops: TourStop[];
  private readonly findRoute: FindRoute;
  private index = 0;
  private phase: Phase;

  constructor(stops: TourStop[], findRoute: FindRoute) {
    this.stops = stops;
    this.findRoute = findRoute;
    this.position = stops[0]!.at;
    this.phase = this.standAt(0);
  }

  get stop(): TourStop {
    return this.stops[this.index]!;
  }

  /** Which stop this is, counted from one. */
  get number(): number {
    return this.index + 1;
  }

  get count(): number {
    return this.stops.length;
  }

  get walking(): boolean {
    return this.phase.kind === 'walking';
  }

  /** From 0 for a normal picture to 1 for a black one. */
  get darkness(): number {
    return this.phase.kind === 'cut' ? 1 - Math.abs((2 * this.phase.gone) / CUT - 1) : 0;
  }

  /** Goes straight to another stop, counted from one. */
  jumpTo(number: number): void {
    this.phase = this.standAt(Math.min(Math.max(number, 1), this.count) - 1);
  }

  update(seconds: number): void {
    // Someone who pauses in the dark still wants to see something.
    if (this.paused && this.phase.kind !== 'cut') return;
    const dt = Math.min(Math.max(seconds, 0), MAX_STEP);
    const { phase } = this;
    if (phase.kind === 'standing') {
      phase.left -= dt;
      this.turnTo(this.stop.look, dt);
      if (phase.left <= 0 && this.number < this.count) this.leave();
    } else if (phase.kind === 'walking') {
      this.walk(phase, dt);
    } else {
      const before = phase.gone;
      phase.gone += dt;
      if (before < CUT / 2 && phase.gone >= CUT / 2) this.lookAt(this.stop);
      if (phase.gone >= CUT) this.phase = { kind: 'standing', left: readingTime(this.stop) };
    }
  }

  private standAt(index: number): Phase {
    this.index = index;
    this.lookAt(this.stop);
    return { kind: 'standing', left: readingTime(this.stop) };
  }

  private lookAt({ at, look }: TourStop): void {
    this.position = at;
    [this.yaw, this.pitch] = directionTo(at, look);
  }

  /** The text of the next stop is shown right away, to be read on the way there. */
  private leave(): void {
    this.index += 1;
    const route = this.findRoute(this.position, this.stop.at);
    this.phase = route ? { kind: 'walking', route, length: lengthOf(route), gone: 0, speed: 0 } : { kind: 'cut', gone: 0 };
  }

  private walk(phase: Phase & { kind: 'walking' }, dt: number): void {
    const { route, length } = phase;
    const rest = length - phase.gone;
    const arriving = rest < LOOK_EARLY;
    const ahead = pointAlong(route, phase.gone + LOOK_AHEAD);
    const wrong = this.turnTo(arriving ? this.stop.look : { ...ahead, up: EYE_HEIGHT - 0.2 }, dt);
    // Nobody walks on while still looking the other way.
    const facing = arriving ? 1 : Math.max(0.08, Math.cos(wrong));
    phase.speed = Math.min(phase.speed + SPEEDING_UP * dt, WALK_SPEED * facing, Math.sqrt(2 * SPEEDING_UP * rest) + 0.05);
    phase.gone = Math.min(length, phase.gone + phase.speed * dt);
    this.position = pointAlong(route, phase.gone);
    if (phase.gone < length) return;
    this.phase = { kind: 'standing', left: Math.max(READING.least, readingTime(this.stop) - length / WALK_SPEED) };
  }

  /** Turns part of the way, and returns how far it still was to the side. */
  private turnTo(look: Position, dt: number): number {
    const [yaw, pitch] = directionTo(this.position, look);
    const wrong = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    const [share, most] = [1 - Math.exp(-TURNING.response * dt), TURNING.most * dt];
    const part = (whole: number): number => Math.min(Math.max(whole * share, -most), most);
    this.yaw += part(wrong);
    this.pitch += part(pitch - this.pitch);
    return wrong;
  }
}

function readingTime({ text }: TourStop): number {
  return Math.max(READING.least, text.split(' ').length / READING.words + 1.5);
}

function directionTo({ x, y }: Point, to: Position): [yaw: number, pitch: number] {
  const [dx, dy] = [to.x - x, to.y - y];
  return [Math.atan2(-dx, -dy), Math.atan2(to.up - EYE_HEIGHT, Math.hypot(dx, dy))];
}

export function lengthOf(route: Point[]): number {
  return route.slice(1).reduce((sum, { x, y }, i) => sum + Math.hypot(x - route[i]!.x, y - route[i]!.y), 0);
}

/** The place after walking a distance along a route, or its end. */
export function pointAlong(route: Point[], distance: number): Point {
  let rest = distance;
  for (let i = 1; i < route.length; i++) {
    const [from, to] = [route[i - 1]!, route[i]!];
    const long = Math.hypot(to.x - from.x, to.y - from.y);
    if (rest < long) return { x: from.x + ((to.x - from.x) * rest) / long, y: from.y + ((to.y - from.y) * rest) / long };
    rest -= long;
  }
  return route.at(-1)!;
}
