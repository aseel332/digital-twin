import {
  Box3,
  BoxGeometry,
  type BufferAttribute,
  type BufferGeometry,
  type Camera,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Raycaster,
  type Scene,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three/webgpu';
import { equipmentGrasps, graspsOn, type Grasp } from '../products/handling.ts';
import { isUnit, type Item } from '../products/stock.ts';
import { itemMatrix } from './instances.ts';

/** How far away something can be pointed at, in metres. */
const REACH = 5;
const OUTLINE_GAP = 0.003;
/** The same colours as the list in the details panel. */
const DOTS = { suction: '#38b6ff', pinch: '#ff5fa2', 'two hands': '#4be08a' } as const;
const DOT_RADIUS = 0.006;

/** Finds the product or other thing that is pointed at, and marks it. */
export class Selection {
  private readonly raycaster = new Raycaster();
  private marker: Group | undefined;

  constructor(
    private readonly scene: Scene,
    private readonly camera: Camera,
  ) {
    this.raycaster.far = REACH;
    // Outlines and grid lines don't block the view.
    this.raycaster.params.Line.threshold = 0;
  }

  /** Points at a spot in the picture, with 0, 0 in the middle and 1, 1 at the top right. */
  pointAt(x: number, y: number): Item | undefined {
    this.clear();
    this.raycaster.setFromCamera(new Vector2(x, y), this.camera);
    const [first] = this.raycaster.intersectObjects(this.scene.children);
    const item = first && itemOf(first.object, first.instanceId);
    if (item) this.mark(item, (first.object as Mesh).geometry);
    return item;
  }

  private mark(item: Item, model: BufferGeometry): void {
    this.marker = createMarker(item, model);
    this.scene.add(this.marker);
  }

  private clear(): void {
    this.marker?.traverse((part) => {
      if (part instanceof Mesh || part instanceof LineSegments) {
        part.geometry.dispose();
        part.material.dispose();
      }
    });
    this.marker?.removeFromParent();
    this.marker = undefined;
  }
}

function itemOf(object: Object3D, index: number | undefined): Item | undefined {
  const items = object.userData.items as Item[] | undefined;
  return index === undefined ? undefined : items?.[index];
}

/** An outline around the item, with dots where a gripper would hold it. */
function createMarker(item: Item, model: BufferGeometry): Group {
  // Around the model itself, because packets lie on their backs in any shape.
  const box = model.boundingBox ?? new Box3().setFromBufferAttribute(model.attributes.position as BufferAttribute);
  const matrix = itemMatrix(item);
  const scale = new Vector3().setFromMatrixScale(matrix);
  const size = box.getSize(new Vector3()).multiply(scale).addScalar(2 * OUTLINE_GAP);
  const outline = new LineSegments(
    new EdgesGeometry(new BoxGeometry(size.x, size.y, size.z)),
    new LineBasicMaterial({ color: '#ffffff' }),
  );
  outline.position.copy(box.getCenter(new Vector3()).multiply(scale));

  const marker = new Group();
  marker.name = 'marker';
  marker.add(outline, ...(isUnit(item) ? graspsOn(item) : equipmentGrasps(item)).flatMap(createDots));
  // The sizes are already scaled, so that the dots stay round.
  marker.position.setFromMatrixPosition(matrix);
  marker.rotation.y = item.turn;
  return marker;
}

/** One dot for a suction cup or a pinched edge, or one for each finger or hand. */
function createDots({ way, on, point, opening = 0 }: Grasp): Mesh[] {
  const half = opening / 2;
  const fingers = on === 'front and back' ? [[0, half], [0, -half]] : [[half, 0], [-half, 0]];
  return (way === 'suction' || opening === 0 ? [[0, 0]] : fingers).map(([x, y]) => {
    const material = new MeshBasicMaterial({ color: DOTS[way], depthTest: false, transparent: true });
    const dot = new Mesh(new SphereGeometry(DOT_RADIUS, 12, 8), material);
    dot.position.set(point.x + x!, point.up, point.y + y!);
    // Drawn last, so dots on the far side show through the product.
    dot.renderOrder = 1;
    return dot;
  });
}
