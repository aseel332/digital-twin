import { BufferGeometry, Float32BufferAttribute, Mesh } from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Loads every model in one of the files that `npm run packets` and `npm run produce` make, by name. */
export async function loadModels(name: 'packets' | 'produce'): Promise<Map<string, BufferGeometry>> {
  const response = await fetch(`${import.meta.env.BASE_URL}models/${name}.glb`);
  if (!response.ok) throw new Error(`${name}.glb did not load (${response.status})`);
  return readModels(await response.arrayBuffer());
}

export async function readModels(file: ArrayBuffer): Promise<Map<string, BufferGeometry>> {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file, '');
  return new Map(
    scene.children.flatMap((node) =>
      // The loader leaves slashes out of the names, and keeps the real ones here.
      node instanceof Mesh ? [[(node.userData.name as string | undefined) ?? node.name, inMetres(node)]] : [],
    ),
  );
}

/** The file holds small whole numbers, to be scaled by each node. */
function inMetres({ geometry, scale }: Mesh): BufferGeometry {
  const { position, normal, uv } = geometry.attributes;
  const values = (of: typeof position, size: 2 | 3, by = 1): Float32BufferAttribute =>
    new Float32BufferAttribute(
      Array.from({ length: of!.count * size }, (_, i) => of!.getComponent(Math.floor(i / size), i % size) * by),
      size,
    );
  const model = new BufferGeometry()
    .setAttribute('position', values(position, 3, scale.x))
    .setAttribute('normal', values(normal, 3));
  if (uv) model.setAttribute('uv', values(uv, 2));
  return model.setIndex(geometry.index);
}
