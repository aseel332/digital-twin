import { Vector3 } from 'three';
import { packetTriangles, SEAL_ROWS } from '../../src/products/piles.ts';
import type { Film } from './film.ts';

/** The outside of a packet, with its points in the order that `packetTriangles` needs. */
export interface Surface {
  positions: Vector3[];
  normals: Vector3[];
}

/**
 * The simulation keeps the points of packets a small gap apart, so a skin is
 * added on every side to make them touch.
 */
export function outerSurface(film: Film, settled: Float64Array): Surface {
  const { columns, rows, skin, at } = film;
  const points = film.points.map((_, i) => new Vector3().fromArray(settled, i * 3));
  const outwards = averageNormals(points, film.triangles);
  const positions = (['front', 'back'] as const).flatMap((side) =>
    Array.from({ length: (columns + 1) * (rows + 1) }, (_, i) => {
      const [column, row] = [i % (columns + 1), Math.floor(i / (columns + 1))];
      // The flat seals move along with the end of the bag that they are part of.
      const nearest = Math.max(SEAL_ROWS, Math.min(rows - SEAL_ROWS, row));
      return points[at(side, column, row)]!.clone().addScaledVector(outwards[at(side, column, nearest)]!, skin);
    }),
  );

  const normals = averageNormals(positions, packetTriangles(film));
  // Film is folded at the sides, not cut, so the sheets run smoothly into each other there.
  // The corners are part of the flat seals, where each sheet faces its own way.
  const sheet = (columns + 1) * (rows + 1);
  for (let row = SEAL_ROWS + 1; row < rows - SEAL_ROWS; row++) {
    for (const column of [0, columns]) {
      const i = row * (columns + 1) + column;
      const both = normals[i]!.clone().add(normals[i + sheet]!);
      // Pressed flat, the sheets face opposite ways, with nothing in between.
      if (both.length() < 0.1) continue;
      both.normalize();
      normals[i]!.copy(both);
      normals[i + sheet]!.copy(both);
    }
  }
  return { positions, normals };
}

function averageNormals(points: Vector3[], triangles: ArrayLike<number>): Vector3[] {
  const normals = points.map(() => new Vector3());
  for (let t = 0; t < triangles.length; t += 3) {
    const corners = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!];
    const [a, b, c] = corners.map((i) => points[i]!) as [Vector3, Vector3, Vector3];
    const across = b.clone().sub(a).cross(c.clone().sub(a));
    for (const corner of corners) normals[corner]!.add(across);
  }
  return normals.map((normal) => normal.normalize());
}
