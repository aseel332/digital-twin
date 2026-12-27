import { BufferGeometry, DataTexture, Float32BufferAttribute, FloatType, Mesh, RGBAFormat } from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { packetTriangles, type PacketPiles } from '../products/piles.ts';
import type { Panel } from '../products/print-layout.ts';

/** Loads the model of every packet in the simulated piles, by name. */
export async function loadPackets(): Promise<Map<string, BufferGeometry>> {
  const response = await fetch(`${import.meta.env.BASE_URL}models/packets.glb`);
  if (!response.ok) throw new Error(`packets.glb did not load (${response.status})`);
  return readPackets(await response.arrayBuffer());
}

export async function readPackets(file: ArrayBuffer): Promise<Map<string, BufferGeometry>> {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file, '');
  return new Map(scene.children.flatMap((node) => (node instanceof Mesh ? [[node.name, inMetres(node)]] : [])));
}

/** The file holds small whole numbers, to be scaled by each node. */
function inMetres({ geometry, scale }: Mesh): BufferGeometry {
  const { position, normal } = geometry.attributes;
  const values = (of: typeof position, by: number): Float32BufferAttribute =>
    new Float32BufferAttribute(
      Array.from({ length: of!.count }, (_, i) => [of!.getX(i) * by, of!.getY(i) * by, of!.getZ(i) * by]).flat(),
      3,
    );
  return new BufferGeometry().setAttribute('position', values(position, scale.x)).setAttribute('normal', values(normal, 1));
}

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
