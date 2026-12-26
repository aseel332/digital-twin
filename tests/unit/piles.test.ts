import { readFileSync } from 'node:fs';
import { Vector2, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import piles from '../../data/piles.json' with { type: 'json' };
import { packOf, PRODUCTS } from '../../src/products/catalogue.ts';
import { graspsOn } from '../../src/products/handling.ts';
import { packetTriangles, type PileList } from '../../src/products/piles.ts';
import { printLayout } from '../../src/products/print-layout.ts';
import { finishPacket, readPackets } from '../../src/world/packet-models.ts';
import { Solid } from './overlap.ts';

// Checks what `npm run packets` made, as it is saved in the repository.

const file = readFileSync('public/models/packets.glb');
const models = await readPackets(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));

/** The points of a model, measured from below the middle of its packet. */
function pointsOf(model: string): Vector3[] {
  const { position } = models.get(model)!.attributes;
  return Array.from({ length: position!.count }, (_, i) => new Vector3().fromBufferAttribute(position!, i));
}

const kinds = Object.entries(piles as PileList).map(([pack, { size, grid, piles: list }]) => ({
  pack,
  size,
  grid,
  film: packOf(PRODUCTS.find((product) => product.pack === pack)!).film!,
  piles: list.map((packets) => packets.map((packet) => ({ ...packet, points: pointsOf(packet.model) }))),
}));

describe('piles.json and packets.glb', () => {
  it('has the same packets in both files', () => {
    const names = kinds.flatMap((kind) => kind.piles.flat().map(({ model }) => model));
    expect(names.toSorted()).toEqual([...models.keys()].toSorted());
    expect(new Set(names).size).toBe(names.length);

    for (const { grid, piles } of kinds) {
      for (const { model, points, low, high, front, seal } of piles.flat()) {
        expect(points, model).toHaveLength(2 * (grid.columns + 1) * (grid.rows + 1));
        for (const [axis, side] of [['x', 'x'], ['y', 'up'], ['z', 'y']] as const) {
          const along = points.map((point) => point[axis]);
          expect(Math.min(...along), model).toBeCloseTo(low[side], 3);
          expect(Math.max(...along), model).toBeCloseTo(high[side], 3);
        }
        // Where grippers would hold it: the middle of the front, and the middle of its top edge.
        const middle = (row: number): Vector3 => points[row * (grid.columns + 1) + grid.columns / 2]!;
        expect(middle(grid.rows / 2).distanceTo(new Vector3(front.x, front.up, front.y)), model).toBeLessThan(0.0002);
        expect(middle(0).distanceTo(new Vector3(seal.x, seal.up, seal.y)), model).toBeLessThan(0.0002);
      }
    }
  });

  it('has a direction for light to hit at every point', () => {
    for (const [name, model] of models) {
      const { normal } = model.attributes;
      const lengths = Array.from({ length: normal!.count }, (_, i) => new Vector3().fromBufferAttribute(normal!, i).length());
      expect(Math.min(...lengths), name).toBeCloseTo(1, 1);
      expect(Math.max(...lengths), name).toBeCloseTo(1, 1);
    }
  });

  it('keeps the contents of every packet, also in the simpler models', () => {
    for (const { grid, piles, film } of kinds) {
      for (const { model, points } of piles.flat()) {
        const litres = [1, 2, 4].map((step) => new Solid(points, packetTriangles(grid, step)).volume * 1000);
        // The film around the contents adds a little. Leaving out points takes some away.
        for (const each of litres) {
          expect(each, model).toBeGreaterThan(film.holds * 0.95);
          expect(each, model).toBeLessThan(film.holds * 1.45);
        }
      }
    }
  });

  it('never lets packets sink into each other or into the shelf', () => {
    for (const { grid, piles } of kinds) {
      const triangles = packetTriangles(grid);
      for (const pile of piles) {
        const solids = pile.map(({ points, base }) => {
          const middle = new Vector3(base.x, base.up, base.y);
          return new Solid(points.map((point) => point.clone().add(middle)), triangles);
        });
        const lowest = Math.min(...solids.flatMap(({ points }) => points.map(({ y }) => y)));
        expect(lowest, pile[0]!.model).toBeCloseTo(0, 3);
        for (const [i, solid] of solids.entries()) {
          for (const other of solids) {
            if (other !== solid) expect(other.deepest(solid), pile[i]!.model).toBeLessThan(0.0035);
          }
        }
      }
    }
  }, 30_000);

  it('lists packets after everything they lie on', () => {
    for (const { piles } of kinds) {
      for (const pile of piles) {
        for (const [i, { model, on, base }] of pile.entries()) {
          expect(on.every((below) => below < i), model).toBe(true);
          expect(on.length > 0 || base.up < 0.001, `${model} floats`).toBe(true);
        }
      }
    }
  });

  it('slumps and leans, unlike a neat stack', () => {
    for (const { piles, size, pack } of kinds) {
      for (const pile of piles) {
        // Packets lying flat would all be equally high.
        const heights = pile.map(({ high, low }) => high.up - low.up);
        expect(Math.max(...heights) - Math.min(...heights), pack).toBeGreaterThan(pack === 'sack' ? 0.0005 : size.depth * 0.1);
      }
    }
  });
});

describe('graspsOn', () => {
  it('puts every grip on the packet as it really lies, also when it is a little smaller', () => {
    const scale = { width: 0.95, depth: 0.9, height: 0.85 };
    for (const { pack, piles } of kinds) {
      const product = PRODUCTS.find((each) => each.pack === pack)!;
      for (const { points, ...model } of piles.flat()) {
        const unit = { id: '', product, location: '', x: 0, y: 0, up: 0, turn: 0, on: [], packet: { model, scale } };
        const scaled = points.map(({ x, y, z }) => new Vector3(x * scale.width, y * scale.height, z * scale.depth));
        for (const { on, point } of graspsOn(unit)) {
          const grip = new Vector3(point.x, point.up, point.y);
          const nearest = Math.min(...scaled.map((each) => each.distanceTo(grip)));
          expect(nearest, `${model.model}: ${on}`).toBeLessThan(0.0002);
        }
      }
    }
  });
});

describe('finishPacket', () => {
  it('prints letters the right way round on both sides', () => {
    for (const { pack, grid, piles } of kinds) {
      const layout = printLayout(PRODUCTS.find((product) => product.pack === pack)!);
      if (layout.kind !== 'packet') throw new Error(`${pack} is not a packet`);
      const { attributes, index } = finishPacket(models.get(piles[0]![0]!.model)!.clone(), grid, layout, 1);
      const [prints, corners] = [attributes.uv!, index!];
      const at = (i: number) => new Vector2(prints.getX(corners.getX(i)), prints.getY(corners.getX(i)));
      for (let i = 0; i < corners.count; i += 3) {
        const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
        // The print is measured downwards, so anticlockwise triangles come out negative, and mirrored ones positive.
        expect(b.sub(a).cross(c.sub(a)), pack).toBeLessThan(0);
      }
      // The first row of the front is the top of the print.
      expect(prints.getY(0)).toBeCloseTo(layout.front.y);
      expect(prints.getX(0)).toBeCloseTo(layout.front.x);
    }
  });
});

describe('packetTriangles', () => {
  const grid = { columns: 8, rows: 10 };

  it('leaves out points for simpler models, but never the edges', () => {
    const [full, half, quarter] = [1, 2, 4].map((step) => packetTriangles(grid, step));
    expect(full).toHaveLength(2 * 8 * 10 * 2 * 3);
    expect(half).toHaveLength(2 * 4 * (4 + 2) * 2 * 3);
    expect(quarter).toHaveLength(2 * 2 * (2 + 2) * 2 * 3);
    for (const corner of [0, 8, 10 * 9, 10 * 9 + 8]) expect(quarter).toContain(corner);
  });

  it('closes the front and back with the same number of triangles, facing opposite ways', () => {
    const triangles = packetTriangles(grid);
    const sheet = 9 * 11;
    const front = triangles.slice(0, triangles.length / 2);
    expect(Math.max(...front)).toBeLessThan(sheet);
    const [a, b, c] = front;
    expect(triangles.slice(front.length, front.length + 3)).toEqual([a! + sheet, c! + sheet, b! + sheet]);
  });
});
