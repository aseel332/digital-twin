import { type Accessor, Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';
import { packetTriangles, type PacketPiles } from '../../src/products/piles.ts';
import type { Surface } from './surface.ts';

/** Positions are stored as whole numbers of this many metres, which halves the file. */
const UNIT = 0.0001;

export interface Model extends Surface {
  name: string;
  grid: PacketPiles['grid'];
}

/** Packs every model into one compressed glTF file, with a node for each. */
export async function writeModels(models: Model[]): Promise<Uint8Array> {
  await MeshoptEncoder.ready;
  const document = new Document();
  const buffer = document.createBuffer();
  const scene = document.createScene('packets');
  document.createExtension(KHRMeshQuantization).setRequired(true);
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });

  const accessor = (type: 'SCALAR' | 'VEC3', values: Int8Array<ArrayBuffer> | Int16Array<ArrayBuffer> | Uint16Array<ArrayBuffer>): Accessor =>
    document.createAccessor().setType(type).setArray(values).setBuffer(buffer);
  // Models made from the same film share one list of triangles.
  const triangles = new Map<string, Accessor>();
  const material = document.createMaterial('film').setRoughnessFactor(0.35).setMetallicFactor(0);

  for (const { name, grid, positions, normals } of models) {
    const shape = `${grid.columns} ${grid.rows}`;
    if (!triangles.has(shape)) triangles.set(shape, accessor('SCALAR', Uint16Array.from(packetTriangles(grid))));
    const points = positions.flatMap((point) => point.toArray().map((value) => Math.round(value / UNIT)));
    const facing = normals.flatMap((normal) => normal.toArray().map((value) => Math.round(value * 127)));
    const primitive = document
      .createPrimitive()
      .setAttribute('POSITION', accessor('VEC3', Int16Array.from(points)))
      .setAttribute('NORMAL', accessor('VEC3', Int8Array.from(facing)).setNormalized(true))
      .setIndices(triangles.get(shape)!)
      .setMaterial(material);
    const mesh = document.createMesh(name).addPrimitive(primitive);
    scene.addChild(document.createNode(name).setMesh(mesh).setScale([UNIT, UNIT, UNIT]));
  }

  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  return io.writeBinary(document);
}
