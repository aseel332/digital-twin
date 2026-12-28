import {
  AnalyticLightNode,
  CubeCamera,
  CubeRenderTarget,
  HalfFloatType,
  Light,
  type Material,
  type Node,
  type NodeBuilder,
  PMREMGenerator,
  type Scene,
  type Texture,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import { bool, float, luminance, max, min, mix, normalWorld, pmremTexture, positionWorld, select, smoothstep, texture3D, uniform, vec2, vec3 } from 'three/tsl';
import type { LightProbeGrid } from 'three/addons/lighting/LightProbeGrid.js';
import { evaluateGridIrradiance } from 'three/addons/tsl/lighting/LightProbeGridNode.js';
import { centreOf } from '../layout/geometry.ts';
import type { Aisles } from '../layout/racks.ts';
import type { Box, Position } from '../layout/types.ts';

/** Size of each side of the picture that shiny surfaces reflect, in pixels. */
const PICTURE_SIZE = 256;
/** Eye height, where most of what people see is reflected from. */
const TAKEN_AT = 1.5;
/** How far past the open ends of the aisles their reflections fade away, in metres. A sudden end would draw a line on the floor. */
const FADE = 2.5;

/** A picture in every direction, blurred more and more for surfaces that are less and less smooth. */
interface Surroundings {
  picture: Texture;
  takenFrom: Position;
}

/** The cold rooms look alike, so they share a picture of one of them. */
interface ColdRooms extends Surroundings {
  /** Where the picture was taken. */
  pictured: Box;
  rooms: Box[];
}

/**
 * What shiny surfaces reflect: a picture of an aisle, taken from its middle.
 * All aisles look alike, so they share it. Cold rooms have their own, for
 * materials that are marked with `onlyInColdRooms`. No material uses both,
 * because some graphics cards allow only 16 pictures for each.
 */
class Reflections extends Light {
  constructor(
    readonly inAisles: Surroundings,
    readonly aisles: Aisles,
    /** The measured light, which tells how much of the aisle can be seen from any point. */
    readonly light: LightProbeGrid,
    readonly coldRooms?: ColdRooms,
  ) {
    super();
    this.name = 'reflections';
  }
}

const COLD = 'cold room';

/** Marks a material as used only in and on the cold rooms, so that it reflects them. */
export function onlyInColdRooms<T extends Material>(material: T): T {
  // Three.js looks at such properties to tell which materials need programs of their own.
  return Object.assign(material, { reflects: COLD });
}

/** The parts of three.js that its types leave out. */
interface Context {
  lightingModel: {
    indirectRadiance(look: (direction: Node<'vec3'>, roughness: Node<'float'>) => Node<'vec3'>, builder: NodeBuilder): void;
  };
  lightProbeIrradiance: Node<'vec3'>;
}

class ReflectionsNode extends AnalyticLightNode<Reflections> {
  static get type(): string {
    return 'ReflectionsNode';
  }

  setup(builder: NodeBuilder): undefined {
    const { inAisles: { picture, takenFrom: from }, aisles, light, coldRooms } = this.light!;
    const { lightingModel, lightProbeIrradiance } = builder.context as Context;
    const takenFrom = new Vector3(from.x, from.up, from.y);

    // Deep inside a shelf less of the aisle can be seen, and it gets darker by the same share.
    const { boundingBox } = light;
    const place = takenFrom.clone().sub(boundingBox.min).divide(boundingBox.getSize(new Vector3()));
    const inTheOpen = evaluateGridIrradiance(texture3D(light.texture!), uniform(place), uniform(light.resolution), normalWorld);
    const open = luminance(lightProbeIrradiance).div(luminance(inTheOpen).max(0.001)).clamp(0, 1);

    // Every aisle is the first one again, a few metres further on.
    const { x, y, width, pitch, count, height } = aisles;
    const across = positionWorld.z.sub(y);
    // There are walls on the low side of x and the high side of y, and the other two sides are open.
    const past = max(vec2(positionWorld.x.sub(x + width), across.negate()), 0).length();
    const besideAisles = across.lessThan(pitch * count).and(positionWorld.x.greaterThan(x)).and(positionWorld.y.lessThan(height));
    const share = select(besideAisles, float(1).sub(smoothstep(0, FADE, past)), 0);
    // Just inside the edges, because right on them there is no distance to work with.
    const position = vec3(positionWorld.x.min(x + width - 0.01), positionWorld.y, across.max(0.01).mod(pitch).add(y));
    const [low, high] = [vec3(x, 0, y), vec3(x + width, height, y + pitch)];

    if (coldRooms && (builder as unknown as { material: { reflects?: string } }).material.reflects === COLD) {
      const { inside, from, to } = inColdRooms(coldRooms);
      const { x, y, up } = coldRooms.takenFrom;
      lightingModel.indirectRadiance((direction, roughness) => {
        const seen = seenFrom(new Vector3(x, up, y), from, direction, to.low, to.high);
        return pmremTexture(coldRooms.picture, select(inside, seen, direction), float(roughness)).rgb.mul(open);
      }, builder);
      return undefined;
    }
    lightingModel.indirectRadiance((direction, roughness) => {
      const seen = seenFrom(takenFrom, position, direction, low, high);
      return pmremTexture(picture, mix(direction, seen, share).normalize(), float(roughness)).rgb.mul(open);
    }, builder);
    return undefined;
  }
}

/** Where a reflected ray leaves the space that was photographed, seen from where the picture was taken. */
function seenFrom(takenFrom: Vector3, position: Node<'vec3'>, direction: Node<'vec3'>, low: Node<'vec3'>, high: Node<'vec3'>): Node<'vec3'> {
  const walls = max(low.sub(position).div(direction), high.sub(position).div(direction));
  const distance = min(min(walls.x, walls.y), walls.z).max(0);
  return position.add(direction.mul(distance)).sub(vec3(takenFrom.x, takenFrom.y, takenFrom.z)).normalize();
}

/** The same place in the photographed cold room, for every point in any of them. Their sizes differ a little. */
function inColdRooms({ pictured, rooms }: ColdRooms) {
  const corner = ({ x, y, up }: Box): Node<'vec3'> => vec3(x, up, y);
  const size = ({ width, depth, height }: Box): Node<'vec3'> => vec3(width, height, depth);
  let from: Node<'vec3'> = positionWorld;
  let inside: Node<'bool'> = bool(false);
  for (const room of rooms) {
    const share = positionWorld.sub(corner(room)).div(size(room));
    const inThis = min(min(share.x, share.y), share.z).greaterThan(0).and(max(max(share.x, share.y), share.z).lessThan(1));
    from = select(inThis, share.mul(size(pictured)).add(corner(pictured)), from);
    inside = inside.or(inThis);
  }
  return { inside, from, to: { low: corner(pictured), high: corner(pictured).add(size(pictured)) } };
}

// The node reads its light when it is set up, which the types can't express.
Reflections.registerNode(ReflectionsNode as never);

/** The middle of the first aisle. */
export function middleOfAisle({ x, y, width, pitch }: Aisles): Position {
  return { x: x + width / 2, y: y + pitch / 2, up: TAKEN_AT };
}

export function middleOfRoom(room: Box): Position {
  return { ...centreOf(room), up: TAKEN_AT };
}

/**
 * Photographs a finished place in every direction, for its shiny surfaces to
 * reflect. Everything that can be seen from there has to be shown first.
 */
export function photograph(renderer: WebGPURenderer, scene: Scene, takenFrom: Position): Surroundings {
  const target = new CubeRenderTarget(PICTURE_SIZE, { type: HalfFloatType });
  const camera = new CubeCamera(0.05, 60, target);
  camera.position.set(takenFrom.x, takenFrom.up, takenFrom.y);
  scene.add(camera);
  camera.update(renderer as never, scene);
  camera.removeFromParent();
  // Blurred versions are for surfaces that are less than perfectly smooth.
  const generator = new PMREMGenerator(renderer);
  const { texture: picture } = generator.fromCubemap(target.texture);
  generator.dispose();
  target.dispose();
  return { picture, takenFrom };
}

/** Lights are used in the order they were made, so this has to come after `light`. */
export function createReflections(inAisles: Surroundings, aisles: Aisles, light: LightProbeGrid, coldRooms?: ColdRooms): Light {
  return new Reflections(inAisles, aisles, light, coldRooms);
}
