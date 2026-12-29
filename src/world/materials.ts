import {
  Color,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Vector2,
} from 'three/webgpu';
import { mix, texture, vec3 } from 'three/tsl';
import type { Finish } from '../layout/building.ts';
import { RACK_PARTS, type RackSurface } from '../layout/racks.ts';
import { frosted } from './frost.ts';
import { holePattern, ribPattern, smudgePattern, steelPattern } from './patterns.ts';
import type { Quality } from './quality.ts';
import { onlyInColdRooms } from './reflections.ts';

export type Materials = Record<Finish, MeshStandardMaterial | MeshStandardNodeMaterial>;

/** Both photo textures cover a 3 m square. */
const TEXTURE_SIZE = 3;

type Rgb = readonly [number, number, number];
/** The average colour of each photo: how much light it reflects, from 0 to 1. */
const CONCRETE_AVERAGE: Rgb = [0.091, 0.093, 0.089];
const WALL_AVERAGE: Rgb = [0.337, 0.258, 0.184];
/** What the real surfaces reflect: pale concrete and white paint. */
const CONCRETE: Rgb = [0.56, 0.53, 0.43];
const WHITE_PAINT: Rgb = [0.76, 0.76, 0.74];
/** The outside walls: cream paint after a few monsoons. */
const OUTER_PAINT: Rgb = [0.3, 0.245, 0.165];

const PAINT = {
  panel: '#e9ecee',
  cladding: '#6b727b',
  plinth: '#6b4a40',
  skirting: '#8f8d88',
  frame: '#b4b8bc',
  steel: '#9aa0a6',
  door: '#a9b2ba',
  dark: '#2a2c2f',
  lamp: '#f4f4f2',
  'rack-post': '#22397c',
  'rack-panel': '#eac600',
  shelf: '#b9bab8',
  bolt: '#d3d5d6',
} as const;

/** From one rib of a cold-room panel to the next, in metres. */
const RIB_SPACING = 0.1;
/** How much of the photo's stains and cracks are left. */
const STAINS = 0.3;

/** The share of red, green and blue light that a surface reflects. */
export function reflectance(finish: Finish | RackSurface['finish']): Color {
  if (finish === 'floor') return new Color(...CONCRETE);
  if (finish === 'ground') return new Color(...CONCRETE_AVERAGE);
  if (finish === 'plaster') return new Color(...WHITE_PAINT);
  if (finish === 'outer-paint') return new Color(...OUTER_PAINT);
  return new Color(PAINT[finish]);
}

/** Loads every surface of the building. Finishes without photos are plain painted colours. */
export async function loadMaterials(quality: Quality): Promise<Materials> {
  const [concrete, wall] = await Promise.all([
    loadSurface('concrete_floor_worn_001', '2k', quality),
    loadSurface('beige_wall_001', '1k', quality),
  ]);
  return {
    floor: smoothFloor(concrete),
    ground: new MeshStandardMaterial(concrete),
    // Smoothed paint, so the bumps in the photo are toned down.
    plaster: new MeshStandardMaterial({
      ...wall,
      color: tint(WALL_AVERAGE, WHITE_PAINT),
      normalScale: new Vector2(0.3, 0.3),
    }),
    'outer-paint': new MeshStandardMaterial({ ...wall, color: tint(WALL_AVERAGE, OUTER_PAINT) }),
    panel: ribbedPanel(quality),
    plinth: painted('plinth', 0.7),
    cladding: painted('cladding', 0.4),
    skirting: painted('skirting', 0.6),
    frame: painted('frame', 0.5),
    steel: painted('steel', 0.45),
    door: painted('door', 0.5),
    dark: painted('dark', 0.6),
    lamp: painted('lamp', 0.5),
  };
}

/** The same concrete as outside, but ground flat and sealed: paler, with only faint stains. */
function smoothFloor({ map, normalMap, roughnessMap }: Surface): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ normalScale: new Vector2(0.25, 0.25) });
  const stains = texture(map).rgb.div(vec3(...CONCRETE_AVERAGE));
  material.colorNode = vec3(...CONCRETE).mul(mix(vec3(1), stains, STAINS));
  if (normalMap) material.normalMap = normalMap;
  if (roughnessMap) material.roughnessMap = roughnessMap;
  return material;
}

/** The walls of cold rooms: steel sheets with shallow ribs, on both sides of thick foam. */
function ribbedPanel({ surfaceDetail, textureSharpness }: Quality): MeshStandardMaterial {
  const panel = onlyInColdRooms(painted('panel', 0.4));
  if (!surfaceDetail) return panel;
  panel.normalMap = ribPattern();
  panel.normalMap.repeat.setScalar(1 / RIB_SPACING);
  panel.normalMap.anisotropy = textureSharpness;
  return panel;
}

export type RackMaterials = Record<'posts' | 'panels' | 'shelves' | 'bolts', MeshStandardNodeMaterial>;

/** Where a rack is decides what it reflects, and whether it has ice on it. */
export type RackPlace = 'aisle' | 'cold room' | 'freezer';

/** `mirrors` is whether there is anything for bare metal to reflect. Without it, metal would be black. */
export function createRackMaterials(quality: Quality, mirrors: boolean, place: RackPlace): RackMaterials {
  const painted = (finish: keyof typeof PAINT, roughness: number): MeshStandardNodeMaterial => {
    const material = new MeshStandardNodeMaterial({ color: PAINT[finish], roughness });
    return place === 'aisle' ? material : onlyInColdRooms(material);
  };
  const posts = painted('rack-post', 0.32);
  posts.alphaMap = holePattern(RACK_PARTS.post, RACK_PARTS.holeSpacing);
  posts.alphaMap.anisotropy = quality.textureSharpness;
  posts.alphaTest = 0.5;

  const shelves = painted('shelf', 0.42);
  shelves.map = steelPattern();
  // The pattern covers 15 cm, which makes each crystal about 1 cm wide.
  shelves.map.repeat.setScalar(6.5);
  shelves.map.anisotropy = quality.textureSharpness;
  if (mirrors) {
    // Damp air has turned the steel in cold rooms dull and pale.
    shelves.metalness = place === 'aisle' ? 0.85 : 0.4;
    // Dusty hands and boxes leave some parts duller than others.
    shelves.roughness = 1;
    shelves.roughnessMap = smudgePattern();
    shelves.roughnessMap.repeat.setScalar(0.9);
  }
  const bolts = painted('bolt', 0.35);
  if (place === 'freezer') {
    frosted(posts, { crust: 0.22, haze: 0.12 });
    frosted(shelves, { crust: 0.25, haze: 0.6 });
    frosted(bolts, { crust: 0.4, haze: 0.4 });
  }
  return { posts, panels: painted('rack-panel', 0.45), shelves, bolts };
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
