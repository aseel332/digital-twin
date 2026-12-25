import {
  Color,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Vector2,
} from 'three/webgpu';
import type { Finish } from '../layout/building.ts';
import { RACK_PARTS, type RackSurface } from '../layout/racks.ts';
import type { RackDesign } from '../layout/types.ts';
import { holePattern, steelPattern } from './patterns.ts';
import type { Quality } from './quality.ts';
import { holeSpacing } from './rack-model.ts';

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

const PAINT = {
  panel: '#e9ecee',
  skirting: '#8f8d88',
  frame: '#b4b8bc',
  steel: '#9aa0a6',
  door: '#a9b2ba',
  dark: '#2a2c2f',
  lamp: '#f4f4f2',
  'rack-post': '#1c3c94',
  'rack-panel': '#e6b400',
  shelf: '#b9bab8',
  bolt: '#d3d5d6',
} as const;

/** The share of red, green and blue light that a surface reflects. */
export function reflectance(finish: Finish | RackSurface['finish']): Color {
  if (finish === 'floor') return new Color(...CONCRETE);
  if (finish === 'ground') return new Color(...CONCRETE_AVERAGE);
  if (finish === 'plaster') return new Color(...WHITE_PAINT);
  return new Color(PAINT[finish]);
}

/** Loads every surface of the building. Finishes without photos are plain painted colours. */
export async function loadMaterials(quality: Quality): Promise<Materials> {
  const [concrete, wall] = await Promise.all([
    loadSurface('concrete_floor_worn_001', '2k', quality),
    loadSurface('beige_wall_001', '1k', quality),
  ]);
  return {
    floor: new MeshStandardMaterial({ ...concrete, color: tint(CONCRETE_AVERAGE, CONCRETE) }),
    ground: new MeshStandardMaterial(concrete),
    // Smoothed paint, so the bumps in the photo are toned down.
    plaster: new MeshStandardMaterial({
      ...wall,
      color: tint(WALL_AVERAGE, WHITE_PAINT),
      normalScale: new Vector2(0.3, 0.3),
    }),
    panel: painted('panel', 0.4),
    skirting: painted('skirting', 0.6),
    frame: painted('frame', 0.5),
    steel: painted('steel', 0.45),
    door: painted('door', 0.5),
    dark: painted('dark', 0.6),
    lamp: painted('lamp', 0.5),
  };
}

export interface RackMaterials {
  posts: MeshStandardMaterial;
  panels: MeshStandardMaterial;
  shelves: MeshStandardMaterial;
  bolts: MeshStandardMaterial;
}

export function createRackMaterials(design: RackDesign, quality: Quality): RackMaterials {
  const posts = painted('rack-post', 0.4);
  posts.alphaMap = holePattern(RACK_PARTS.post, holeSpacing(design));
  posts.alphaMap.anisotropy = quality.textureSharpness;
  posts.alphaTest = 0.5;

  const shelves = painted('shelf', 0.42);
  shelves.map = steelPattern();
  // The pattern covers 25 cm, which makes each crystal about 2 cm wide.
  shelves.map.repeat.setScalar(4);
  shelves.map.anisotropy = quality.textureSharpness;
  return { posts, panels: painted('rack-panel', 0.45), shelves, bolts: painted('bolt', 0.35) };
}

function painted(finish: keyof typeof PAINT, roughness: number): MeshStandardMaterial {
  return new MeshStandardMaterial({ color: PAINT[finish], roughness });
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
