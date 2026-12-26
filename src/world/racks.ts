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
import { centreOf } from '../layout/geometry.ts';
import { LABEL_SIZE, shelfLocations, type RackBay, type ShelfLocation, type TieBeam } from '../layout/racks.ts';
import type { Position, RackDesign, Side } from '../layout/types.ts';
import { createRackMaterials } from './materials.ts';
import type { Quality } from './quality.ts';
import { createBayModel, tieBeamGeometry } from './rack-model.ts';

/** How far a label stands off the shelf, so the two don't flicker. */
const LABEL_LIFT = 0.0004;
const CORNER = 0.002;
/** How much light white label paper and printer ink reflect. */
const PAPER = 0.82;
const INK = 0.03;

/** Draws one detailed bay many times, which is far quicker than separate bays. */
export function createRacks(bays: RackBay[], ties: TieBeam[], design: RackDesign, quality: Quality, mirrors: boolean): Group {
  const group = new Group();
  group.name = 'racks';
  const [first] = bays;
  if (!first) return group;

  const model = createBayModel(first.box, design);
  const materials = createRackMaterials(design, quality, mirrors);
  for (const part of ['posts', 'panels', 'shelves', 'bolts'] as const) {
    if (part === 'bolts' && !quality.smallParts) continue;
    const mesh = new InstancedMesh(model[part], materials[part], bays.length);
    mesh.name = `rack-${part}`;
    bays.forEach(({ box, facing }, index) => {
      mesh.setMatrixAt(index, standing({ ...centreOf(box), up: box.up }, facing));
    });
    group.add(mesh);
  }
  if (ties.length > 0) group.add(new Mesh(tieBeamGeometry(ties, design), materials.posts));
  group.add(createLabels(bays.flatMap((bay) => shelfLocations(bay, design)), quality));
  return group;
}

/** Turns something made with its front towards higher y, and moves it into place. */
function standing({ x, y, up }: Position, facing: Side): Matrix4 {
  return new Matrix4().makeRotationY(facing === 'high' ? 0 : Math.PI).setPosition(x, up, y);
}

function createLabels(locations: ShelfLocation[], quality: Quality): InstancedMesh {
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
    const y = label.y + (facing === 'high' ? LABEL_LIFT : -LABEL_LIFT);
    mesh.setMatrixAt(index, standing({ ...label, y }, facing));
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
