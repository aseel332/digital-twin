import { BufferGeometry, DataTexture, Float32BufferAttribute, FloatType, RGBAFormat } from 'three/webgpu';
import { packetTriangles, type PacketPiles } from '../products/piles.ts';
import type { Panel } from '../products/print-layout.ts';

/**
 * The model that all packets of one kind share: the triangles, and where each
 * point is on the print. The points themselves are different for every packet,
 * so they come from `packetPoints`. One model for each step, from good to simple.
 */
export function createPacketModels(
  grid: PacketPiles['grid'],
  { front, back }: { front: Panel; back: Panel },
  steps: readonly number[],
): BufferGeometry[] {
  const { columns, rows } = grid;
  const places = [front, back].flatMap((panel) =>
    Array.from({ length: (columns + 1) * (rows + 1) }, (_, i) => {
      const [across, down] = [(i % (columns + 1)) / columns, Math.floor(i / (columns + 1)) / rows];
      // The back is seen from the other side, so its print runs the other way.
      return [panel.x + panel.width * (panel === front ? across : 1 - across), panel.y + panel.height * down];
    }).flat(),
  );
  const uv = new Float32BufferAttribute(places, 2);
  // Three.js counts the points by their positions, and draws flat facets if they have no directions.
  const unused = new Float32BufferAttribute(new Float32Array((places.length / 2) * 3), 3);
  return steps.map((step) => {
    const model = new BufferGeometry().setAttribute('position', unused).setAttribute('normal', unused).setAttribute('uv', uv);
    model.setIndex(packetTriangles(grid, step));
    return model;
  });
}

/** Every point of several packets, as a picture that the shader can look them up in. Each packet has a row of positions and then a row of directions. */
export function packetPoints(packets: BufferGeometry[]): DataTexture {
  const points = packets[0]!.attributes.position!.count;
  const values = new Float32Array(packets.length * 2 * points * 4);
  packets.forEach(({ attributes }, packet) => {
    [attributes.position!, attributes.normal!].forEach((attribute, row) => {
      for (let i = 0; i < points; i++) {
        values.set([attribute.getX(i), attribute.getY(i), attribute.getZ(i)], ((packet * 2 + row) * points + i) * 4);
      }
    });
  });
  const picture = new DataTexture(values, points, packets.length * 2, RGBAFormat, FloatType);
  picture.needsUpdate = true;
  return picture;
}
