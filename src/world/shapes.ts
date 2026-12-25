import { BoxGeometry, type BufferGeometry, CylinderGeometry, Quaternion, Vector3 } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Box, Pipe, Position } from '../layout/types.ts';

// The floor plan's x, y and up are Three.js x, z and y.

/** One mesh's worth of boxes, with textures laid out in metres across all of them. */
export function boxesGeometry(boxes: Box[]): BufferGeometry {
  return mergeGeometries(boxes.map(boxGeometry));
}

function boxGeometry({ x, y, up, width, depth, height }: Box): BufferGeometry {
  const geometry = new BoxGeometry(width, height, depth);
  geometry.translate(x + width / 2, up + height / 2, y + depth / 2);

  // Texture positions come from the place in the store, so a surface made of
  // several boxes has no visible joins and nothing is stretched.
  const { position, normal, uv } = geometry.attributes;
  for (let i = 0; i < position!.count; i++) {
    const [px, py, pz] = [position!.getX(i), position!.getY(i), position!.getZ(i)];
    if (Math.abs(normal!.getX(i)) > 0.5) uv!.setXY(i, pz, py);
    else if (Math.abs(normal!.getY(i)) > 0.5) uv!.setXY(i, px, pz);
    else uv!.setXY(i, px, py);
  }
  return geometry;
}

export function pipeGeometry({ along, from, to, at, up, radius }: Pipe): BufferGeometry {
  const start = along === 'x' ? { x: from, y: at, up } : { x: at, y: from, up };
  const end = along === 'x' ? { x: to, y: at, up } : { x: at, y: to, up };
  return rodGeometry(start, end, radius);
}

/** A cylinder between two points. */
export function rodGeometry(from: Position, to: Position, radius: number): BufferGeometry {
  const start = new Vector3(from.x, from.up, from.y);
  const end = new Vector3(to.x, to.up, to.y);
  const direction = end.clone().sub(start);
  const geometry = new CylinderGeometry(radius, radius, direction.length(), 16);
  geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()));
  const middle = start.add(end).multiplyScalar(0.5);
  return geometry.translate(middle.x, middle.y, middle.z);
}
