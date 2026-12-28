import { Box3, BoxGeometry, type BufferAttribute, type BufferGeometry, EdgesGeometry, LineBasicMaterial, LineSegments, Vector3 } from 'three/webgpu';
import type { Item } from '../products/stock.ts';
import { itemMatrix, rotationOf } from './copies.ts';

const GAP = 0.003;

/** The twelve edges of a box around the origin. */
export function createOutline(size: Vector3): LineSegments<EdgesGeometry, LineBasicMaterial> {
  return new LineSegments(new EdgesGeometry(new BoxGeometry(size.x, size.y, size.z)), new LineBasicMaterial({ color: '#ffffff' }));
}

/** An outline around an item, however it lies. `model` is its exact shape, because packets can have any. */
export function outlineOf(item: Item, model: BufferGeometry): LineSegments<EdgesGeometry, LineBasicMaterial> {
  const box = model.boundingBox ?? new Box3().setFromBufferAttribute(model.attributes.position as BufferAttribute);
  const matrix = itemMatrix(item);
  const outline = createOutline(box.getSize(new Vector3()).multiply(new Vector3().setFromMatrixScale(matrix)).addScalar(2 * GAP));
  outline.position.copy(box.getCenter(new Vector3()).applyMatrix4(matrix));
  outline.quaternion.copy(rotationOf(item));
  return outline;
}

/** Makes an outline green, and lets it show through everything, as a guide for people. */
export function mark(outline: LineSegments<EdgesGeometry, LineBasicMaterial>): LineSegments {
  outline.material.color.set('#38ff6a');
  outline.material.depthTest = false;
  outline.renderOrder = 1;
  return outline;
}
