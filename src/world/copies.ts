import {
  type BufferGeometry,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type Intersection,
  type Material,
  Matrix4,
  Mesh,
  MeshStandardNodeMaterial,
  type Node,
  Quaternion,
  type Raycaster,
  Vector3,
} from 'three/webgpu';
import { attribute, cross, Fn, normalGeometry, normalLocal, positionGeometry, vec3 } from 'three/tsl';
import type { Size } from '../layout/types.ts';
import { isUnit, type Item } from '../products/stock.ts';

/** How far away each simpler model takes over, in metres. The change is smaller than a pixel by then. */
export const LEVELS_FROM = [0, 3.5, 9] as const;

const NOT_SHOWN = 255;
const WHOLE: Size = { width: 1, depth: 1, height: 1 };

export interface CopiesOptions {
  /** One model for each level of detail, starting with the best. The last one is used for all levels after it. */
  levels: BufferGeometry[];
  /** Has to use `placed` for its positions. */
  material: Material;
  items: Item[];
  /** The number of the spot that each item belongs to. Spots are shown and hidden as a whole. */
  spotOf: (item: Item) => number;
  /** Which print an item gets, and which of the models that the material knows. */
  look?: (item: Item) => { sheet: number; model?: number };
  /** The exact shape of an item, for pointing at it. Defaults to the best model. */
  shapeOf?: (item: Item) => BufferGeometry;
}

/**
 * Draws many items that share a model, and only the ones that can be seen. All
 * items at a spot get the same level of detail, so showing or hiding a spot
 * only copies its part of a list.
 */
export class Copies extends Group {
  readonly items: Item[];
  readonly shapeOf: (item: Item) => BufferGeometry;
  /** Where the items of each spot start in the list. */
  private readonly starts: number[];
  private readonly values: Values;
  private readonly levels: { mesh: Mesh<InstancedBufferGeometry>; attributes: Attributes }[];
  private shown: Uint8Array;

  constructor(name: string, { levels, material, items, spotOf, look, shapeOf = () => levels[0]! }: CopiesOptions) {
    super();
    this.name = name;
    this.shapeOf = shapeOf;
    const spots = new Map(items.map((item) => [item, spotOf(item)]));
    this.items = items.toSorted((a, b) => spots.get(a)! - spots.get(b)!);
    const count = Math.max(...spots.values()) + 1;
    this.starts = Array.from({ length: count + 1 }, () => 0);
    for (const spot of spots.values()) this.starts[spot + 1]!++;
    for (let spot = 0; spot < count; spot++) this.starts[spot + 1]! += this.starts[spot]!;

    this.values = valuesOf(this.items, look);
    this.levels = levels.map((model) => {
      const geometry = new InstancedBufferGeometry();
      geometry.setIndex(model.index);
      for (const [key, attribute] of Object.entries(model.attributes)) geometry.setAttribute(key, attribute);
      const attributes = attributesFor(this.values);
      for (const [key, attribute] of Object.entries(attributes)) geometry.setAttribute(key, attribute);
      const mesh = new Mesh(geometry, material);
      // Spots outside the picture are left out already.
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      return { mesh, attributes };
    });
    this.add(...this.levels.map(({ mesh }) => mesh));
    this.shown = new Uint8Array(count).fill(NOT_SHOWN);
    this.show(new Float32Array(count));
  }

  /** Shows the items at each spot as they look from its distance. Spots that can't be seen are infinitely far away. */
  show(distances: ArrayLike<number>): void {
    const shown = this.shown.map((_, spot) => levelAt(distances[spot]!, this.levels.length));
    if (shown.every((level, spot) => level === this.shown[spot])) return;
    this.shown = shown;

    this.levels.forEach(({ mesh, attributes }, level) => {
      let count = 0;
      shown.forEach((each, spot) => {
        if (each !== level) return;
        const [from, to] = [this.starts[spot]!, this.starts[spot + 1]!];
        for (const key of KEYS) {
          const { array, itemSize } = attributes[key];
          (array as Float32Array).set(this.values[key].subarray(from * itemSize, to * itemSize), count * itemSize);
        }
        count += to - from;
      });
      // Meshes with nothing to draw stay visible, so that their textures are ready before they are first needed.
      mesh.geometry.instanceCount = count;
      for (const key of KEYS) {
        attributes[key].clearUpdateRanges();
        attributes[key].addUpdateRange(0, count * attributes[key].itemSize);
        attributes[key].needsUpdate = count > 0;
      }
    });
  }

  /** Finds every item that a ray hits, including ones that are not being drawn. */
  override raycast(raycaster: Raycaster, hits: Intersection[]): void {
    const probe = new Mesh();
    this.items.forEach((item, instanceId) => {
      probe.geometry = this.shapeOf(item);
      probe.matrixWorld = itemMatrix(item);
      const found: Intersection[] = [];
      probe.raycast(raycaster, found);
      hits.push(...found.map((hit) => ({ ...hit, object: this, instanceId })));
    });
  }
}

/** Which model to use at a distance, out of `count`. */
export function levelAt(distance: number, count: number): number {
  if (distance === Infinity) return NOT_SHOWN;
  const level = LEVELS_FROM.findLastIndex((from) => distance >= from);
  return Math.min(level, count - 1);
}

const KEYS = ['place', 'stretch', 'rotation'] as const;
type Values = Record<(typeof KEYS)[number], Float32Array>;
type Attributes = Record<(typeof KEYS)[number], InstancedBufferAttribute>;

/**
 * Everything that differs from one copy to the next, four numbers at a time.
 * The number of its print comes after its place, and of its model after its size.
 */
function valuesOf(items: Item[], look: CopiesOptions['look']): Values {
  const values: Values = {
    place: new Float32Array(items.length * 4),
    stretch: new Float32Array(items.length * 4),
    rotation: new Float32Array(items.length * 4),
  };
  items.forEach((item, index) => {
    const { width, height, depth } = stretchOf(item);
    const { sheet, model = 0 } = look?.(item) ?? { sheet: 0 };
    values.place.set([item.x, item.up, item.y, sheet], index * 4);
    values.stretch.set([width, height, depth, model], index * 4);
    values.rotation.set(rotationOf(item).toArray(), index * 4);
  });
  return values;
}

function attributesFor(values: Values): Attributes {
  const empty = (key: keyof Values): InstancedBufferAttribute =>
    new InstancedBufferAttribute(new Float32Array(values[key].length), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
  return { place: empty('place'), stretch: empty('stretch'), rotation: empty('rotation') };
}

/** How much bigger an item is than its model. Products share models that are one metre in every direction. */
export function stretchOf(item: Item): Size {
  if (!isUnit(item)) return WHOLE;
  if (item.piece) {
    const { scale } = item.piece;
    return { width: scale, depth: scale, height: scale };
  }
  return item.packet?.scale ?? item.product.size;
}

const UPWARDS = new Vector3(0, 1, 0);

/** How an item is turned. The floor plan's `y` is Three.js z, and `up` is y. */
export function rotationOf({ turn, rotation }: Item): Quaternion {
  return rotation
    ? new Quaternion(rotation.x, rotation.up, rotation.y, rotation.w)
    : new Quaternion().setFromAxisAngle(UPWARDS, turn);
}

/** Puts a model where an item is. The shader does the same in `placed`. */
export function itemMatrix(item: Item): Matrix4 {
  const { width, height, depth } = stretchOf(item);
  return new Matrix4()
    .makeRotationFromQuaternion(rotationOf(item))
    .scale(new Vector3(width, height, depth))
    .setPosition(item.x, item.up, item.y);
}

/** The number of the print that a copy gets. */
export const sheetOf = attribute<'vec4'>('place', 'vec4').w;
/** The number of its model, for materials that know several. */
export const modelOf = attribute<'vec4'>('stretch', 'vec4').w;

/** The position of a model's corners, moved to where each copy is. */
export function placed(position: Node<'vec3'> = positionGeometry, normal: Node<'vec3'> = normalGeometry): Node<'vec3'> {
  return Fn(() => {
    const place = attribute<'vec4'>('place', 'vec4');
    const stretch = attribute<'vec4'>('stretch', 'vec4').xyz;
    const rotation = attribute<'vec4'>('rotation', 'vec4');
    const turned = (v: Node<'vec3'>) =>
      v.add(cross(rotation.xyz, cross(rotation.xyz, v).add(v.mul(rotation.w))).mul(2));
    normalLocal.assign(turned(vec3(normal).div(stretch)).normalize());
    return turned(vec3(position).mul(stretch)).add(place.xyz);
  })();
}

/** One plain colour, for copies that have no print. */
export function plainMaterial(color: string, roughness: number): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ color, roughness });
  material.positionNode = placed();
  return material;
}
