import { readFileSync } from 'node:fs';
import { Vector2, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import piles from '../../data/piles.json' with { type: 'json' };
import { packOf, PRODUCTS } from '../../src/products/catalogue.ts';
import { graspsOn } from '../../src/products/handling.ts';
import { packetTriangles, type PileList } from '../../src/products/piles.ts';
import { printLayout } from '../../src/products/print-layout.ts';
import { readModels } from '../../src/world/model-file.ts';
import { createPacketModels, packetPoints } from '../../src/world/packet-models.ts';
import { Solid } from './overlap.ts';

// Checks what `npm run packets` made, as it is saved in the repository.

const file = readFileSync('public/models/packets.glb');
const models = await readModels(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));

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
    for (const { grid, piles, film } of kinds) {
      const triangles = packetTriangles(grid);
      // A few millimetres, or a little more for thick sacks. Real ones give way too.
      const most = Math.max(0.0035, film.thickness * 0.04);
      for (const pile of piles) {
        const solids = pile.map(({ points, base }) => {
          const middle = new Vector3(base.x, base.up, base.y);
          return new Solid(points.map((point) => point.clone().add(middle)), triangles);
        });
        const lowest = Math.min(...solids.flatMap(({ points }) => points.map(({ y }) => y)));
        expect(lowest, pile[0]!.model).toBeCloseTo(0, 3);
        for (const [i, solid] of solids.entries()) {
          for (const other of solids) {
            if (other !== solid) expect(other.deepest(solid), pile[i]!.model).toBeLessThan(most);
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
    for (const { piles, size, pack, film } of kinds) {
      for (const pile of piles) {
        // Packets lying flat would all be equally high.
        const heights = pile.map(({ high, low }) => high.up - low.up);
        expect(Math.max(...heights) - Math.min(...heights), pack).toBeGreaterThan(film.thickness > 0.1 ? 0.0005 : size.depth * 0.1);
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
        for (const { way, on, point, opening = 0, lengthways } of graspsOn(unit)) {
          const grip = new Vector3(point.x, point.up, point.y);
          if (on === 'underneath') {
            // Both hands are well inside the longer side, at the height of the floor.
            const long = (axis: 'x' | 'z') => Math.max(...scaled.map((each) => each[axis])) - Math.min(...scaled.map((each) => each[axis]));
            expect(opening, model.model).toBeCloseTo(Math.max(long('x'), long('z')) / 2, 3);
            expect(lengthways, model.model).toBe(long('z') > long('x'));
            expect(point.up, model.model).toBeCloseTo(0);
            continue;
          }
          if (way === 'two hands') {
            // Each hand touches the side of the sack that sticks out the most.
            const axis = on === 'sides' ? 'x' : 'z';
            const along = scaled.map((each) => each[axis]);
            expect(grip[axis] - opening / 2, `${model.model}: ${on}`).toBeCloseTo(Math.min(...along), 3);
            expect(grip[axis] + opening / 2, `${model.model}: ${on}`).toBeCloseTo(Math.max(...along), 3);
            continue;
          }
          const nearest = Math.min(...scaled.map((each) => each.distanceTo(grip)));
          expect(nearest, `${model.model}: ${on}`).toBeLessThan(0.0002);
        }
      }
    }
  });
});

describe('createPacketModels', () => {
  it('prints letters the right way round on both sides', () => {
    for (const { pack, grid, piles } of kinds) {
      const layout = printLayout(PRODUCTS.find((product) => product.pack === pack)!);
      if (layout.kind !== 'packet') throw new Error(`${pack} is not a packet`);
      const [best, ...simpler] = createPacketModels(grid, layout, [1, 2, 4]);
      const [prints, corners] = [best!.attributes.uv!, best!.index!];
      expect(prints.count, pack).toBe(models.get(piles[0]![0]!.model)!.attributes.position!.count);
      // Simpler models leave out triangles, and use the same points.
      for (const model of simpler) expect(model.index!.count, pack).toBeLessThan(corners.count / 2);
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

describe('packetPoints', () => {
  it('keeps the points and directions of every packet, one packet after the other', () => {
    const packets = [...models.values()].slice(0, 3);
    const { data, width, height } = packetPoints(packets).image as { data: Float32Array; width: number; height: number };
    expect([width, height]).toEqual([packets[0]!.attributes.position!.count, 2 * packets.length]);
    packets.forEach(({ attributes }, packet) => {
      for (const [row, name] of (['position', 'normal'] as const).entries()) {
        for (const point of [0, 7, width - 1]) {
          const at = ((packet * 2 + row) * width + point) * 4;
          const kept = new Vector3(data[at], data[at + 1], data[at + 2]);
          expect(kept.distanceTo(new Vector3().fromBufferAttribute(attributes[name]!, point)), name).toBeLessThan(1e-6);
        }
      }
    });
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
