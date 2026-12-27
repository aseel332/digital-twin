import { Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { createFilm } from '../../scripts/packets/film.ts';
import { writeModels } from '../../scripts/model-file.ts';
import { settle } from '../../scripts/packets/simulation.ts';
import { outerSurface } from '../../scripts/packets/surface.ts';
import { packetTriangles } from '../../src/products/piles.ts';
import { readModels } from '../../src/world/model-file.ts';
import { Solid } from './overlap.ts';

// Two small packets with coarse film, one dropped onto the other, take a fraction of a second.
const design = { width: 0.12, length: 0.16, holds: 0.2, thickness: 0.035 };
const space = { width: 0.2, depth: 0.2 };
const film = createFilm(design, 8);
const drops = [
  { x: 0.01, y: 0, up: 0.03, turn: 0.1 },
  { x: -0.02, y: 0.01, up: 0.08, turn: -0.2 },
];
const settled = settle(film, drops, space, 1.5, 1);

const pointsOf = (packet: Float64Array): Vector3[] =>
  Array.from({ length: packet.length / 3 }, (_, i) => new Vector3().fromArray(packet, i * 3));
const [lower, upper] = settled.map(pointsOf) as [Vector3[], Vector3[]];

describe('createFilm', () => {
  it('starts as an empty bag of the right size', () => {
    const [across, along] = [film.points.map(({ x }) => x), film.points.map(({ y }) => y)];
    expect(Math.max(...across) - Math.min(...across)).toBeCloseTo(design.width);
    expect(Math.max(...along) - Math.min(...along)).toBeCloseTo(design.length);
  });

  it('joins the two sheets at every edge, and nowhere else', () => {
    const { columns, rows, at } = film;
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++) {
        // The seals at both ends are one square high.
        const joined = column === 0 || column === columns || row <= 1 || row >= rows - 1;
        expect(at('front', column, row) === at('back', column, row), `${column} ${row}`).toBe(joined);
      }
    }
  });

  it('leaves no holes: next to every triangle is another, running the opposite way', () => {
    const edges = new Map<string, number>();
    for (let i = 0; i < film.triangles.length; i += 3) {
      const [a, b, c] = film.triangles.slice(i, i + 3) as unknown as [number, number, number];
      for (const [from, to] of [[a, b], [b, c], [c, a]] as const) {
        const edge = `${Math.min(from, to)} ${Math.max(from, to)}`;
        edges.set(edge, (edges.get(edge) ?? 0) + (from < to ? 1 : -1));
      }
    }
    expect([...edges].filter(([, balance]) => balance !== 0)).toEqual([]);
  });
});

describe('settle', () => {
  it('keeps the contents of each packet', () => {
    for (const points of [lower, upper]) {
      expect(new Solid(points, film.triangles).volume * 1000).toBeCloseTo(design.holds, 2);
    }
  });

  it('does not stretch the film', () => {
    for (const points of [lower, upper]) {
      const longest = Math.max(...film.threads.map(({ a, b, length }) => points[a]!.distanceTo(points[b]!) / length));
      expect(longest).toBeLessThan(1.05);
    }
  });

  it('lays one packet on the other, and both on the shelf', () => {
    const closest = Math.min(...upper.map((point) => Math.min(...lower.map((other) => other.distanceTo(point)))));
    expect(closest / film.gap).toBeCloseTo(1, 1);
    const lowest = (points: Vector3[]): number => Math.min(...points.map(({ y }) => y));
    expect(lowest(lower)).toBeCloseTo(film.skin, 4);
    const middle = (points: Vector3[]): number => points.reduce((sum, { y }) => sum + y, 0) / points.length;
    // At least as far apart as the contents would be thick, if they were spread out evenly.
    expect(middle(upper) - middle(lower)).toBeGreaterThan(film.volume / (design.width * design.length));
  });

  it('keeps packets inside the free space', () => {
    const narrow = { width: 0.13, depth: 0.2 };
    const [points] = settle(film, [{ x: 0.04, y: 0, up: 0.03, turn: 0 }], narrow, 0.6, 1).map(pointsOf);
    expect(Math.max(...points!.map(({ x }) => Math.abs(x)))).toBeLessThanOrEqual(narrow.width / 2);
  });

  it('comes to rest', () => {
    const soon = settle(film, drops, space, 1.52, 1).map(pointsOf);
    const moved = [lower, upper].flatMap((points, packet) => points.map((point, i) => point.distanceTo(soon[packet]![i]!)));
    // In a fiftieth of a second. A packet that is still falling moves twelve times as far.
    expect(Math.max(...moved)).toBeLessThan(0.001);
  });

  it('gives the same pile for the same seed, and another for a new seed', () => {
    const short = (seed: number) => settle(film, drops, space, 0.3, seed);
    expect(short(1)).toEqual(short(1));
    expect(short(2)).not.toEqual(short(1));
  });
});

describe('writeModels', () => {
  it('saves packets that the app reads back unchanged', async () => {
    const surfaces = settled.map((points) => outerSurface(film, points));
    const flat = (vectors: Vector3[]): number[] => vectors.flatMap((vector) => vector.toArray());
    const triangles = packetTriangles(film);
    const file = await writeModels(
      'packets',
      surfaces.map(({ positions, normals }, i) => ({ name: `packet-${i + 1}`, triangles, positions: flat(positions), normals: flat(normals) })),
    );
    const models = await readModels(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
    expect([...models.keys()]).toEqual(['packet-1', 'packet-2']);
    for (const [i, { positions, normals }] of surfaces.entries()) {
      const { position, normal } = models.get(`packet-${i + 1}`)!.attributes;
      for (const [j, point] of positions.entries()) {
        // Rounded to a tenth of a millimetre, and to about a degree.
        expect(new Vector3().fromBufferAttribute(position!, j).distanceTo(point)).toBeLessThan(0.0001);
        expect(new Vector3().fromBufferAttribute(normal!, j).angleTo(normals[j]!)).toBeLessThan(0.02);
      }
    }
  });

  it('draws the outside of a packet a little around its contents', () => {
    const { positions } = outerSurface(film, settled[0]!);
    const outside = new Solid(positions, packetTriangles(film));
    expect(outside.volume * 1000).toBeGreaterThan(design.holds);
    expect(outside.volume * 1000).toBeLessThan(design.holds * 1.8);
  });
});
