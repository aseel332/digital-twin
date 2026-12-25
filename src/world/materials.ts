import { Color, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, type Texture, TextureLoader, Vector2 } from 'three/webgpu';
import type { Finish } from '../layout/building.ts';
import type { Quality } from './quality.ts';

export type Materials = Record<Finish, MeshStandardMaterial>;

/** Both photo textures cover a 3 m square. */
const TEXTURE_SIZE = 3;

type Rgb = readonly [number, number, number];
/** The average colour of each photo: how much light it reflects, from 0 to 1. */
const CONCRETE_AVERAGE: Rgb = [0.091, 0.093, 0.089];
const WALL_AVERAGE: Rgb = [0.337, 0.258, 0.184];
/** What the real surfaces reflect: pale concrete and white paint. */
const CONCRETE: Rgb = [0.36, 0.345, 0.31];
const WHITE_PAINT: Rgb = [0.76, 0.76, 0.74];

/** Loads every surface of the building. Finishes without photos are plain painted colours. */
export async function loadMaterials(quality: Quality): Promise<Materials> {
  const [concrete, wall] = await Promise.all([
    loadSurface('concrete_floor_worn_001', '2k', quality),
    loadSurface('beige_wall_001', '1k', quality),
  ]);
  const plain = (color: string, roughness: number): MeshStandardMaterial =>
    new MeshStandardMaterial({ color, roughness });
  return {
    floor: new MeshStandardMaterial({ ...concrete, color: tint(CONCRETE_AVERAGE, CONCRETE) }),
    ground: new MeshStandardMaterial(concrete),
    // Smoothed paint, so the bumps in the photo are toned down.
    plaster: new MeshStandardMaterial({
      ...wall,
      color: tint(WALL_AVERAGE, WHITE_PAINT),
      normalScale: new Vector2(0.3, 0.3),
    }),
    panel: plain('#e9ecee', 0.4),
    skirting: plain('#8f8d88', 0.6),
    frame: plain('#b4b8bc', 0.5),
    steel: plain('#9aa0a6', 0.45),
    door: plain('#a9b2ba', 0.5),
    dark: plain('#2a2c2f', 0.6),
    lamp: plain('#f4f4f2', 0.5),
  };
}

/** The tint that turns a photo's average colour into the wanted one. */
function tint(average: Rgb, wanted: Rgb): Color {
  return new Color(wanted[0] / average[0], wanted[1] / average[1], wanted[2] / average[2]);
}

interface Surface {
  map: Texture;
  normalMap?: Texture;
  roughnessMap?: Texture;
}

async function loadSurface(name: string, resolution: string, quality: Quality): Promise<Surface> {
  const loader = new TextureLoader();
  const load = async (kind: string): Promise<Texture> => {
    const texture = await loader.loadAsync(`${import.meta.env.BASE_URL}textures/${name}_${kind}_${resolution}.jpg`);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.setScalar(1 / TEXTURE_SIZE);
    texture.anisotropy = quality.textureSharpness;
    return texture;
  };
  const [map, normalMap, roughnessMap] = await Promise.all([
    load('diff'),
    ...(quality.surfaceDetail ? [load('nor_gl'), load('rough')] : []),
  ]);
  map!.colorSpace = SRGBColorSpace;
  return { map: map!, ...(normalMap && { normalMap }), ...(roughnessMap && { roughnessMap }) };
}
