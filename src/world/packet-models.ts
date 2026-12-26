import { BufferGeometry, Float32BufferAttribute, Mesh } from 'three/webgpu';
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

/** Adds what a packet needs to be drawn: its triangles, and where they are on the print. */
export function finishPacket(
  packet: BufferGeometry,
  grid: PacketPiles['grid'],
  { front, back }: { front: Panel; back: Panel },
  step: number,
): BufferGeometry {
  const { columns, rows } = grid;
  const places = [front, back].flatMap((panel) =>
    Array.from({ length: (columns + 1) * (rows + 1) }, (_, i) => {
      const [across, down] = [(i % (columns + 1)) / columns, Math.floor(i / (columns + 1)) / rows];
      // The back is seen from the other side, so its print runs the other way.
      return [panel.x + panel.width * (panel === front ? across : 1 - across), panel.y + panel.height * down];
    }).flat(),
  );
  packet.setAttribute('uv', new Float32BufferAttribute(places, 2));
  packet.setIndex(packetTriangles(grid, step));
  return packet;
}
