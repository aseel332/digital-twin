import {
  BoxGeometry,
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
} from 'three/webgpu';
import { graspsFor, type Grasp } from '../products/handling.ts';
import type { Unit } from '../products/stock.ts';
import { unitMatrix } from './products.ts';

/** How far away a product can be pointed at, in metres. */
const REACH = 5;
const OUTLINE_GAP = 0.003;
/** The same colours as the list in the details panel. */
const DOT = { suction: '#38b6ff', pinch: '#ff5fa2', radius: 0.006 } as const;

/** Finds the product that is pointed at, and marks it. */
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
  pointAt(x: number, y: number): Unit | undefined {
    this.clear();
    this.raycaster.setFromCamera(new Vector2(x, y), this.camera);
    const [first] = this.raycaster.intersectObjects(this.scene.children);
    const unit = first && unitOf(first.object, first.instanceId);
    if (unit) this.mark(unit);
    return unit;
  }

  private mark(unit: Unit): void {
    this.marker = createMarker(unit);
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

function unitOf(object: Object3D, index: number | undefined): Unit | undefined {
  const units = object.userData.units as Unit[] | undefined;
  return index === undefined ? undefined : units?.[index];
}

/** An outline around the unit, with dots where a gripper would hold it. */
function createMarker(unit: Unit): Group {
  const { width, depth, height } = unit.product.size;
  const [wide, high, deep] = [width, height, depth].map((length) => length + 2 * OUTLINE_GAP) as [number, number, number];
  const outline = new LineSegments(
    new EdgesGeometry(new BoxGeometry(wide, high, deep)),
    new LineBasicMaterial({ color: '#ffffff' }),
  );
  outline.position.y = height / 2;

  const marker = new Group();
  marker.name = 'marker';
  marker.add(outline, ...graspsFor(unit.product).flatMap(createDots));
  marker.applyMatrix4(unitMatrix(unit));
  return marker;
}

/** One dot for a suction cup, or one for each finger of a gripper. */
function createDots({ way, on, point, opening = 0 }: Grasp): Mesh[] {
  const half = opening / 2;
  const fingers = on === 'front and back' ? [[0, half], [0, -half]] : [[half, 0], [-half, 0]];
  return (way === 'suction' ? [[0, 0]] : fingers).map(([x, y]) => {
    const material = new MeshBasicMaterial({ color: DOT[way], depthTest: false, transparent: true });
    const dot = new Mesh(new SphereGeometry(DOT.radius, 12, 8), material);
    dot.position.set(point.x + x!, point.up, point.y + y!);
    // Drawn last, so dots on the far side show through the product.
    dot.renderOrder = 1;
    return dot;
  });
}
