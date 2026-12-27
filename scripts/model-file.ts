import { type Accessor, Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';

/** Positions are stored as whole numbers of this many metres, which halves the file. */
const UNIT = 0.0001;

export interface Model {
  name: string;
  /** Three numbers for each point, in metres. */
  positions: ArrayLike<number>;
  normals: ArrayLike<number>;
  /** Two numbers for each point, from 0 to 1. */
  uv?: ArrayLike<number>;
  /** Models with the same list share it. */
  triangles: ArrayLike<number>;
}

/** Packs every model into one compressed glTF file, with a node for each. */
export async function writeModels(name: string, models: Model[]): Promise<Uint8Array> {
  await MeshoptEncoder.ready;
  const document = new Document();
  const buffer = document.createBuffer();
  const scene = document.createScene(name);
  document.createExtension(KHRMeshQuantization).setRequired(true);
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });

  const accessor = (
    type: 'SCALAR' | 'VEC2' | 'VEC3',
    values: Int8Array<ArrayBuffer> | Int16Array<ArrayBuffer> | Uint16Array<ArrayBuffer>,
  ): Accessor => document.createAccessor().setType(type).setArray(values).setBuffer(buffer);
  const whole = (values: ArrayLike<number>, by: number): number[] => Array.from(values, (value) => Math.round(value * by));
  const triangles = new Map<ArrayLike<number>, Accessor>();
  const material = document.createMaterial(name).setRoughnessFactor(0.35).setMetallicFactor(0);

  for (const model of models) {
    if (!triangles.has(model.triangles)) triangles.set(model.triangles, accessor('SCALAR', Uint16Array.from(model.triangles)));
    const primitive = document
      .createPrimitive()
      .setAttribute('POSITION', accessor('VEC3', Int16Array.from(whole(model.positions, 1 / UNIT))))
      .setAttribute('NORMAL', accessor('VEC3', Int8Array.from(whole(model.normals, 127))).setNormalized(true))
      .setIndices(triangles.get(model.triangles)!)
      .setMaterial(material);
    if (model.uv) {
      primitive.setAttribute('TEXCOORD_0', accessor('VEC2', Uint16Array.from(whole(model.uv, 65535))).setNormalized(true));
    }
    const mesh = document.createMesh(model.name).addPrimitive(primitive);
    scene.addChild(document.createNode(model.name).setMesh(mesh).setScale([UNIT, UNIT, UNIT]));
  }

  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  return io.writeBinary(document);
}
