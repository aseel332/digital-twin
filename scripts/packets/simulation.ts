import { seededRandom } from '../../src/random.ts';
import type { Film } from './film.ts';

/** Where a packet starts before it drops onto the pile, in metres and radians. */
export interface Drop {
  x: number;
  y: number;
  up: number;
  turn: number;
}

/** The free space on the shelf, centred on x = 0 and y = 0, with y towards the front. */
export interface Space {
  width: number;
  depth: number;
}

const GRAVITY = 9.81;
const STEPS_PER_SECOND = 720;
/** Seconds to fill the packets in the air before they fall. */
const FILLING = 0.25;
/** Packets are lowered rather than thrown, so nothing falls faster than this. */
const TOP_SPEED = 0.6;
/** How much of its sideways movement a point loses each step while it touches something. */
const GRIP = { shelf: 0.5, packet: 0.5 } as const;
/** How many times each step goes over the film, so that it hardly stretches. */
const ROUNDS = 3;
/** How firmly the contents keep their thickness. */
const PACKED = 0.3;
/** How strongly crumpled film pushes back, compared with stretched film, which doesn't give at all. */
const CRUMPLE = 0.002;
const BEND = 0.001;

/**
 * Drops packets onto a shelf and lets them settle. Each is a closed bag of film
 * that can crumple but not stretch, holding contents whose volume never changes.
 * The film is a net of points. Points of different packets can't come closer
 * than the film's `gap`.
 *
 * Returns the points of each packet, as x, up and y: the order that Three.js uses.
 */
export function settle(film: Film, drops: Drop[], space: Space, seconds: number, seed: number): Float64Array[] {
  const random = seededRandom(seed);
  const perPacket = film.points.length;
  const count = perPacket * drops.length;
  const now = new Float64Array(count * 3);
  drops.forEach(({ x, y, up, turn }, packet) => {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    film.points.forEach((point, i) => {
      const at = (packet * perPacket + i) * 3;
      now[at] = x + point.x * cos - point.y * sin;
      // Slightly rough, so the film doesn't crumple the same way everywhere.
      now[at + 1] = up + point.bulge + (random() - 0.5) * 0.002;
      now[at + 2] = y + point.x * sin + point.y * cos;
    });
  });

  const before = now.slice();
  const speed = new Float64Array(count * 3);
  const dt = 1 / STEPS_PER_SECOND;
  const steps = Math.round(seconds * STEPS_PER_SECOND);
  const contacts = new Contacts(film, drops.length);

  for (let step = 0; step < steps; step++) {
    const time = step * dt;
    const falling = time > FILLING;
    // Calmer towards the end, so the pile comes to rest.
    const keep = 1 - (time > seconds * 0.7 ? 12 : 3) * dt;
    before.set(now);
    for (let i = 0; i < count * 3; i++) {
      let velocity = speed[i]! * keep;
      if (falling && i % 3 === 1) velocity -= GRAVITY * dt;
      now[i]! += Math.max(-TOP_SPEED, Math.min(TOP_SPEED, velocity)) * dt;
    }

    const fill = film.volume * Math.min(1, time / FILLING);
    for (let packet = 0; packet < drops.length; packet++) {
      const start = packet * perPacket;
      for (let round = 0; round < ROUNDS; round++) holdTogether(film, now, start);
      holdVolume(film, now, start, fill);
    }
    contacts.separate(now, before);
    keepOnShelf(film.skin, now, before, space);

    for (let i = 0; i < count * 3; i++) speed[i] = (now[i]! - before[i]!) / dt;
  }
  return drops.map((_, packet) => now.slice(packet * perPacket * 3, (packet + 1) * perPacket * 3));
}

/** Film doesn't stretch. It crumples easily, and resists sharp folds a little. */
function holdTogether({ threads, folds, across }: Film, now: Float64Array, start: number): void {
  for (const { a, b, length } of threads) pull(now, start + a, start + b, length, 1, CRUMPLE);
  for (const { a, b, length } of folds) pull(now, start + a, start + b, length, 0, BEND);
  for (const { a, b, length } of across) pull(now, start + a, start + b, length, PACKED, 0);
}

function pull(now: Float64Array, a: number, b: number, length: number, whenLong: number, whenShort: number): void {
  const [i, j] = [a * 3, b * 3];
  const dx = now[j]! - now[i]!;
  const dy = now[j + 1]! - now[i + 1]!;
  const dz = now[j + 2]! - now[i + 2]!;
  const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (distance < 1e-9) return;
  const share = (0.5 * (distance > length ? whenLong : whenShort) * (distance - length)) / distance;
  now[i]! += dx * share;
  now[i + 1]! += dy * share;
  now[i + 2]! += dz * share;
  now[j]! -= dx * share;
  now[j + 1]! -= dy * share;
  now[j + 2]! -= dz * share;
}

/** Pushes the film in or out, until it holds exactly this much. */
function holdVolume({ triangles, points }: Film, now: Float64Array, start: number, wanted: number): void {
  const pushes = new Float64Array(points.length * 3);
  let volume = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!];
    const [i, j, k] = [(start + a) * 3, (start + b) * 3, (start + c) * 3];
    const [ax, ay, az] = [now[i]!, now[i + 1]!, now[i + 2]!];
    const [bx, by, bz] = [now[j]! - ax, now[j + 1]! - ay, now[j + 2]! - az];
    const [cx, cy, cz] = [now[k]! - ax, now[k + 1]! - ay, now[k + 2]! - az];
    // Points straight out of the triangle, and is twice as long as its area.
    const [nx, ny, nz] = [by * cz - bz * cy, bz * cx - bx * cz, bx * cy - by * cx];
    volume += (ax * nx + ay * ny + az * nz) / 6;
    for (const point of [a, b, c]) {
      pushes[point * 3]! += nx / 6;
      pushes[point * 3 + 1]! += ny / 6;
      pushes[point * 3 + 2]! += nz / 6;
    }
  }
  const total = pushes.reduce((sum, push) => sum + push * push, 0);
  if (total === 0) return;
  const amount = (wanted - volume) / total;
  for (let i = 0; i < pushes.length; i++) now[start * 3 + i]! += pushes[i]! * amount;
}

function keepOnShelf(skin: number, now: Float64Array, before: Float64Array, { width, depth }: Space): void {
  const [right, front] = [width / 2 - skin, depth / 2 - skin];
  for (let i = 0; i < now.length; i += 3) {
    now[i] = Math.max(-right, Math.min(right, now[i]!));
    now[i + 2] = Math.max(-front, Math.min(front, now[i + 2]!));
    if (now[i + 1]! >= skin) continue;
    now[i + 1] = skin;
    now[i]! -= (now[i]! - before[i]!) * GRIP.shelf;
    now[i + 2]! -= (now[i + 2]! - before[i + 2]!) * GRIP.shelf;
  }
}

/** Keeps packets out of each other, and each packet out of itself. */
class Contacts {
  private readonly gap: number;
  private readonly packetOf: Int32Array;
  private readonly columnOf: Int32Array;
  private readonly rowOf: Int32Array;
  /** The first point in each cell of space, and the next one in the same cell after each point. */
  private readonly cells = new Map<number, number>();
  private readonly next: Int32Array;

  constructor({ gap, points }: Film, packets: number) {
    const everyPoint = (value: (point: Film['points'][number], packet: number) => number): Int32Array =>
      Int32Array.from({ length: points.length * packets }, (_, i) =>
        value(points[i % points.length]!, Math.floor(i / points.length)),
      );
    this.gap = gap;
    this.packetOf = everyPoint((_, packet) => packet);
    this.columnOf = everyPoint((point) => point.column);
    this.rowOf = everyPoint((point) => point.row);
    this.next = everyPoint(() => -1);
  }

  separate(now: Float64Array, before: Float64Array): void {
    const { gap, cells, next } = this;
    const cellOf = (value: number): number => Math.floor(value / gap) + 512;
    const key = (x: number, y: number, z: number): number => (x * 1024 + y) * 1024 + z;

    // Points only look at the ones already placed in the cells around them, so each pair is seen once.
    cells.clear();
    for (let a = 0; a < next.length; a++) {
      const [x, y, z] = [cellOf(now[a * 3]!), cellOf(now[a * 3 + 1]!), cellOf(now[a * 3 + 2]!)];
      for (let cx = x - 1; cx <= x + 1; cx++) {
        for (let cy = y - 1; cy <= y + 1; cy++) {
          for (let cz = z - 1; cz <= z + 1; cz++) {
            for (let b = cells.get(key(cx, cy, cz)) ?? -1; b >= 0; b = next[b]!) {
              if (!this.areNeighbours(a, b)) pushApart(a * 3, b * 3, gap, now, before);
            }
          }
        }
      }
      const own = key(x, y, z);
      next[a] = cells.get(own) ?? -1;
      cells.set(own, a);
    }
  }

  /** Close together on the same film, or right across from each other near a seam. */
  private areNeighbours(a: number, b: number): boolean {
    const { packetOf, columnOf, rowOf } = this;
    if (packetOf[a] !== packetOf[b]) return false;
    return Math.abs(columnOf[a]! - columnOf[b]!) + Math.abs(rowOf[a]! - rowOf[b]!) < 4;
  }
}

function pushApart(i: number, j: number, gap: number, now: Float64Array, before: Float64Array): void {
  const dx = now[j]! - now[i]!;
  const dy = now[j + 1]! - now[i + 1]!;
  const dz = now[j + 2]! - now[i + 2]!;
  const squared = dx * dx + dy * dy + dz * dz;
  if (squared >= gap * gap || squared < 1e-12) return;
  const distance = Math.sqrt(squared);
  const share = (0.5 * (gap - distance)) / distance;
  // Whatever they slid past each other is partly undone.
  const sx = now[i]! - before[i]! - now[j]! + before[j]!;
  const sy = now[i + 1]! - before[i + 1]! - now[j + 1]! + before[j + 1]!;
  const sz = now[i + 2]! - before[i + 2]! - now[j + 2]! + before[j + 2]!;
  const along = (sx * dx + sy * dy + sz * dz) / squared;
  const grip = 0.5 * GRIP.packet;
  const mx = dx * share + grip * (sx - along * dx);
  const my = dy * share + grip * (sy - along * dy);
  const mz = dz * share + grip * (sz - along * dz);
  now[i]! -= mx;
  now[i + 1]! -= my;
  now[i + 2]! -= mz;
  now[j]! += mx;
  now[j + 1]! += my;
  now[j + 2]! += mz;
}
