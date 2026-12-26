import { Triangle, Vector3 } from 'three/webgpu';

/** The size of the squares that sort the triangles of a solid, seen from above. */
const CELL = 0.01;
/** Points almost never lie exactly below an edge if they are moved by less than a hundredth of a millimetre. */
const NUDGE = new Vector3(0.0000037, 0, 0.0000053);

/** A closed surface, as x, y and z of each point, and the corners of each triangle. */
export class Solid {
  private readonly triangles: Triangle[] = [];
  private readonly cells = new Map<string, Triangle[]>();

  constructor(
    readonly points: Vector3[],
    corners: ArrayLike<number>,
  ) {
    for (let i = 0; i < corners.length; i += 3) {
      const [a, b, c] = [points[corners[i]!]!, points[corners[i + 1]!]!, points[corners[i + 2]!]!];
      const triangle = new Triangle(a, b, c);
      this.triangles.push(triangle);
      const [fromX, toX] = [Math.min(a.x, b.x, c.x), Math.max(a.x, b.x, c.x)].map((x) => Math.floor(x / CELL));
      const [fromZ, toZ] = [Math.min(a.z, b.z, c.z), Math.max(a.z, b.z, c.z)].map((z) => Math.floor(z / CELL));
      for (let x = fromX!; x <= toX!; x++) {
        for (let z = fromZ!; z <= toZ!; z++) {
          const cell = `${x} ${z}`;
          if (!this.cells.has(cell)) this.cells.set(cell, []);
          this.cells.get(cell)!.push(triangle);
        }
      }
    }
  }

  /** In cubic metres. Only right if every triangle runs anticlockwise from outside. */
  get volume(): number {
    const across = new Vector3();
    return this.triangles.reduce((sum, { a, b, c }) => sum + a.dot(across.crossVectors(b, c)) / 6, 0);
  }

  /** How deep the points of another solid are inside this one, at most. Zero if they are apart. */
  deepest(other: Solid): number {
    const inside = other.points.map((point) => point.clone().add(NUDGE)).filter((point) => this.contains(point));
    return Math.max(0, ...inside.map((point) => this.distanceTo(point)));
  }

  /** A line straight up from a point inside crosses the surface an odd number of times. */
  contains({ x, y, z }: Vector3): boolean {
    let inside = false;
    for (const { a, b, c } of this.cells.get(`${Math.floor(x / CELL)} ${Math.floor(z / CELL)}`) ?? []) {
      // Twice the area of the triangles between the point and each edge, seen from above.
      const ofA = (b.x - x) * (c.z - z) - (b.z - z) * (c.x - x);
      const ofB = (c.x - x) * (a.z - z) - (c.z - z) * (a.x - x);
      const ofC = (a.x - x) * (b.z - z) - (a.z - z) * (b.x - x);
      if (!(ofA > 0 && ofB > 0 && ofC > 0) && !(ofA < 0 && ofB < 0 && ofC < 0)) continue;
      if ((ofA * a.y + ofB * b.y + ofC * c.y) / (ofA + ofB + ofC) > y) inside = !inside;
    }
    return inside;
  }

  private distanceTo(point: Vector3): number {
    const closest = new Vector3();
    let nearest = Infinity;
    for (const triangle of this.triangles) {
      // Skips triangles that can't be nearer, which is most of them.
      const reach = nearest + Math.max(triangle.a.distanceTo(triangle.b), triangle.a.distanceTo(triangle.c));
      if (triangle.a.distanceToSquared(point) > reach * reach) continue;
      nearest = Math.min(nearest, triangle.closestPointToPoint(point, closest).distanceTo(point));
    }
    return nearest;
  }
}
