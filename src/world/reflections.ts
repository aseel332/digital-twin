import {
  AnalyticLightNode,
  CubeCamera,
  CubeRenderTarget,
  HalfFloatType,
  Light,
  type Node,
  type NodeBuilder,
  PMREMGenerator,
  type Scene,
  type Texture,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import { float, luminance, max, min, normalWorld, pmremTexture, positionWorld, select, texture3D, uniform, vec3 } from 'three/tsl';
import type { LightProbeGrid } from 'three/addons/lighting/LightProbeGrid.js';
import { evaluateGridIrradiance } from 'three/addons/tsl/lighting/LightProbeGridNode.js';
import type { Aisles } from '../layout/racks.ts';
import type { Position } from '../layout/types.ts';

/** Size of each side of the picture that shiny surfaces reflect, in pixels. */
const PICTURE_SIZE = 256;
/** Eye height, where most of what people see is reflected from. */
const TAKEN_AT = 1.5;

/**
 * What shiny surfaces reflect: a picture of an aisle in every direction, taken
 * from its middle. All aisles look alike, so they share it.
 */
class Reflections extends Light {
  constructor(
    readonly picture: Texture,
    readonly aisles: Aisles,
    /** The measured light, which tells how much of the aisle can be seen from any point. */
    readonly light: LightProbeGrid,
  ) {
    super();
    this.name = 'reflections';
  }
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
    const { picture, aisles, light } = this.light!;
    const { lightingModel, lightProbeIrradiance } = builder.context as Context;
    const takenFrom = middleOf(aisles);

    // Deep inside a shelf less of the aisle can be seen, and it gets darker by the same share.
    const { boundingBox } = light;
    const place = takenFrom.clone().sub(boundingBox.min).divide(boundingBox.getSize(new Vector3()));
    const inTheOpen = evaluateGridIrradiance(texture3D(light.texture!), uniform(place), uniform(light.resolution), normalWorld);
    const open = luminance(lightProbeIrradiance).div(luminance(inTheOpen).max(0.001)).clamp(0, 1);

    // Every aisle is the first one again, a few metres further on.
    const { x, y, width, pitch, count, height } = aisles;
    const across = positionWorld.z.sub(y);
    const inAisles = across.greaterThan(0).and(across.lessThan(pitch * count))
      .and(positionWorld.x.greaterThan(x)).and(positionWorld.x.lessThan(x + width)).and(positionWorld.y.lessThan(height));
    const position = vec3(positionWorld.x, positionWorld.y, across.mod(pitch).add(y));
    const [low, high] = [vec3(x, 0, y), vec3(x + width, height, y + pitch)];

    lightingModel.indirectRadiance((direction, roughness) => {
      // Where the reflected ray leaves the aisle, seen from where the picture was taken.
      const walls = max(low.sub(position).div(direction), high.sub(position).div(direction));
      const distance = min(min(walls.x, walls.y), walls.z).max(0);
      const seen = position.add(direction.mul(distance)).sub(vec3(takenFrom.x, takenFrom.y, takenFrom.z)).normalize();
      return pmremTexture(picture, select(inAisles, seen, direction), float(roughness)).rgb.mul(open);
    }, builder);
    return undefined;
  }
}
// The node reads its light when it is set up, which the types can't express.
Reflections.registerNode(ReflectionsNode as never);

/** The middle of the first aisle. */
export function photographedFrom({ x, y, width, pitch }: Aisles): Position {
  return { x: x + width / 2, y: y + pitch / 2, up: TAKEN_AT };
}

function middleOf(aisles: Aisles): Vector3 {
  const { x, y, up } = photographedFrom(aisles);
  return new Vector3(x, up, y);
}

/**
 * Photographs the finished first aisle in every direction, for its shiny
 * surfaces to reflect. Lights are used in the order they were made, so this has
 * to come after `light`.
 */
export function takeReflections(renderer: WebGPURenderer, scene: Scene, aisles: Aisles, light: LightProbeGrid): Light {
  const target = new CubeRenderTarget(PICTURE_SIZE, { type: HalfFloatType });
  const camera = new CubeCamera(0.05, 60, target);
  camera.position.copy(middleOf(aisles));
  scene.add(camera);
  camera.update(renderer as never, scene);
  camera.removeFromParent();
  // Blurred versions are for surfaces that are less than perfectly smooth.
  const generator = new PMREMGenerator(renderer);
  const { texture } = generator.fromCubemap(target.texture);
  generator.dispose();
  target.dispose();
  return new Reflections(texture, aisles, light);
}
