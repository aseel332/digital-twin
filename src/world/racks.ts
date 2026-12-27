import {
  DataArrayTexture,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshStandardNodeMaterial,
  RedFormat,
  Shape,
  ShapeGeometry,
} from 'three/webgpu';
import { attribute, float, mix, texture, uv, vec2, vec3 } from 'three/tsl';
import { printLabels } from '../labels/label-sheets.ts';
import { LABEL_PIXELS } from '../labels/shelf-label.ts';
import { frontOf } from '../layout/front.ts';
import { centreOf } from '../layout/geometry.ts';
import { LABEL_SIZE, type RackBay, type ShelfLocation, type TieBeam } from '../layout/racks.ts';
import type { Position } from '../layout/types.ts';
import { createRackMaterials, type RackPlace } from './materials.ts';
import type { Quality } from './quality.ts';
import { createBayModel, tieBeamGeometry } from './rack-model.ts';

/** How far a label stands off the shelf, so the two don't flicker. */
const LABEL_LIFT = 0.0004;
const CORNER = 0.002;
/** How much light white label paper and printer ink reflect. */
const PAPER = 0.82;
const INK = 0.03;

/** Draws one detailed bay of each kind many times, which is far quicker than separate bays. */
export function createRacks(bays: RackBay[], ties: TieBeam[], quality: Quality, mirrors: boolean, isFrosty: (bay: RackBay) => boolean = () => false): Group {
  const group = new Group();
  group.name = 'racks';
  if (bays.length === 0) return group;

  // Racks without panels are only used in cold rooms.
  const placeOf = (bay: RackBay): RackPlace => (isFrosty(bay) ? 'freezer' : bay.rack.open ? 'cold room' : 'aisle');
  const places = new Set<RackPlace>([...(ties.length > 0 ? ['aisle' as const] : []), ...bays.map(placeOf)]);
  const materials = new Map([...places].map((place) => [place, createRackMaterials(quality, mirrors, place)]));
  for (const alike of Map.groupBy(bays, (bay) => JSON.stringify([bay.box.height, bay.rack, placeOf(bay)])).values()) {
    const { box, facing, rack } = alike[0]!;
    const own = materials.get(placeOf(alike[0]!))!;
    const { width, depth } = frontOf(box, facing);
    const model = createBayModel({ width, depth, height: box.height }, rack);
    for (const part of ['posts', 'panels', 'shelves', 'bolts'] as const) {
      const geometry = model[part];
      if (!geometry || (part === 'bolts' && !quality.smallParts)) continue;
      const mesh = new InstancedMesh(geometry, own[part], alike.length);
      mesh.name = `rack-${part}`;
      alike.forEach((bay, index) => {
        mesh.setMatrixAt(index, standing({ ...centreOf(bay.box), up: bay.box.up }, frontOf(bay.box, bay.facing).turn));
      });
      group.add(mesh);
    }
  }
  if (ties.length > 0) group.add(new Mesh(tieBeamGeometry(ties), materials.get('aisle')!.posts));
  return group;
}

/** Turns something made with its front towards higher y, and moves it into place. */
function standing({ x, y, up }: Position, turn: number): Matrix4 {
  return new Matrix4().makeRotationY(turn).setPosition(x, up, y);
}

/** Draws the label of every location, on the edge of its shelf or pallet. */
export function createLabels(locations: ShelfLocation[], quality: Quality): InstancedMesh {
  const { size, sheets, pixels, places } = printLabels(locations.map((location) => location.code));
  const printed = new DataArrayTexture(pixels, size, size, sheets);
  printed.format = RedFormat;
  printed.magFilter = LinearFilter;
  printed.minFilter = LinearMipmapLinearFilter;
  printed.generateMipmaps = true;
  printed.anisotropy = quality.textureSharpness;
  printed.needsUpdate = true;

  const sticker = roundedRectangle(LABEL_SIZE.width, LABEL_SIZE.height, CORNER, quality.smallParts ? 3 : 1);
  const corners = places.flatMap(({ sheet, x, y }) => [x / size, y / size, sheet]);
  sticker.setAttribute('labelPlace', new InstancedBufferAttribute(new Float32Array(corners), 3));

  const material = new MeshStandardNodeMaterial({ roughness: 0.55 });
  const place = attribute('labelPlace', 'vec3');
  const scale = vec2(LABEL_PIXELS.width / size, LABEL_PIXELS.height / size);
  // Decimals are cut off, so half a sheet is added to keep 6.9999 from becoming 6.
  const brightness = texture(printed, place.xy.add(uv().mul(scale))).depth(place.z.add(0.5)).r;
  material.colorNode = vec3(mix(float(INK), float(PAPER), brightness));

  const mesh = new InstancedMesh(sticker, material, locations.length);
  mesh.name = 'shelf-labels';
  locations.forEach(({ label, facing }, index) => {
    const { at, turn } = frontOf({ ...label, width: 0, depth: 0 }, facing);
    mesh.setMatrixAt(index, standing({ ...at(0, -LABEL_LIFT), up: label.up }, turn));
  });
  return mesh;
}

/** A flat sticker facing higher y, with texture positions from its top left corner. */
function roundedRectangle(width: number, height: number, corner: number, roundness: number): ShapeGeometry {
  const [right, top] = [width / 2, height / 2];
  const shape = new Shape()
    .moveTo(-right + corner, -top)
    .lineTo(right - corner, -top)
    .quadraticCurveTo(right, -top, right, -top + corner)
    .lineTo(right, top - corner)
    .quadraticCurveTo(right, top, right - corner, top)
    .lineTo(-right + corner, top)
    .quadraticCurveTo(-right, top, -right, top - corner)
    .lineTo(-right, -top + corner)
    .quadraticCurveTo(-right, -top, -right + corner, -top);
  const geometry = new ShapeGeometry(shape, roundness);
  const { position, uv: places } = geometry.attributes;
  for (let i = 0; i < position!.count; i++) {
    places!.setXY(i, position!.getX(i) / width + 0.5, 0.5 - position!.getY(i) / height);
  }
  return geometry;
}
