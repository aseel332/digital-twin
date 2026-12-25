import { type BufferGeometry, CylinderGeometry } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RACK_PARTS, type TieBeam } from '../layout/racks.ts';
import type { Box, RackDesign, Size } from '../layout/types.ts';
import { boxesGeometry } from './shapes.ts';

/** Real posts have about 12 holes between one shelf and the next. */
const HOLES_PER_SHELF = 12;
/** Panels stop just above the floor. */
const PANEL_GAP = 0.02;

/** One bay, standing in the middle of the floor with its front towards higher y. */
export interface BayModel {
  posts: BufferGeometry;
  panels: BufferGeometry;
  shelves: BufferGeometry;
  bolts: BufferGeometry;
}

export function holeSpacing({ shelfHeights }: RackDesign): number {
  return (shelfHeights[1]! - shelfHeights[0]!) / HOLES_PER_SHELF;
}

export function createBayModel(size: Size, design: RackDesign): BayModel {
  const { post, postSteel, panel, shelfEdge, shelfSteel } = RACK_PARTS;
  const { width, depth, height } = size;
  const [left, right, back, front] = [-width / 2, width / 2, -depth / 2, depth / 2];

  // Posts are angles: one side faces the aisle (or the back), the other the next bay.
  const postBoxes = [front - postSteel, back + panel].flatMap((y): Box[] => {
    const sideY = y > 0 ? front - post : back + panel;
    return [
      { x: left + panel, y, up: 0, width: post, depth: postSteel, height },
      { x: right - panel - post, y, up: 0, width: post, depth: postSteel, height },
      { x: left + panel, y: sideY, up: 0, width: postSteel, depth: post - postSteel, height },
      { x: right - panel - postSteel, y: sideY, up: 0, width: postSteel, depth: post - postSteel, height },
    ];
  });

  const upright = { up: PANEL_GAP, height: height - PANEL_GAP };
  const side = { ...upright, y: back + panel, width: panel, depth: depth - panel - postSteel };
  const panelBoxes: Box[] = [
    { ...upright, x: left, y: back, width, depth: panel },
    { ...side, x: left },
    { ...side, x: right - panel },
  ];

  // Shelves are sheets with all four edges folded down, held between the posts.
  const inside = {
    x: left + panel + postSteel,
    y: back + panel + postSteel,
    width: width - 2 * (panel + postSteel),
    depth: depth - panel - 2 * postSteel,
  };
  const shelfBoxes = design.shelfHeights.flatMap((top): Box[] => {
    const edge = { up: top - shelfEdge, height: shelfEdge - shelfSteel };
    const farY = inside.y + inside.depth - shelfSteel;
    const farX = inside.x + inside.width - shelfSteel;
    return [
      { ...inside, up: top - shelfSteel, height: shelfSteel },
      { ...inside, ...edge, y: farY, depth: shelfSteel },
      { ...inside, ...edge, depth: shelfSteel },
      { ...inside, ...edge, width: shelfSteel },
      { ...inside, ...edge, x: farX, width: shelfSteel },
    ];
  });

  const bolts = design.shelfHeights.flatMap((top) =>
    [left + panel + post / 2, right - panel - post / 2].flatMap((x) => boltGeometry(x, top - shelfEdge / 2, front)),
  );

  return {
    posts: withHoles(boxesGeometry(postBoxes), postBoxes, 'up', boltHeight(design), holeSpacing(design)),
    panels: boxesGeometry(panelBoxes),
    shelves: boxesGeometry(shelfBoxes),
    bolts: mergeGeometries(bolts),
  };
}

/** The same slotted angle as the posts, lying across the tops of the aisles. */
export function tieBeamGeometry(beams: TieBeam[], design: RackDesign): BufferGeometry {
  const { post, postSteel } = RACK_PARTS;
  const boxes = beams.flatMap(({ x, from, to, up }): Box[] => [
    { x, y: from, up, width: postSteel, depth: to - from, height: post },
    {
      ...{ x: x + postSteel, y: from, up: up + post - postSteel },
      ...{ width: post - postSteel, depth: to - from, height: postSteel },
    },
  ]);
  return withHoles(boxesGeometry(boxes), boxes, 'y', beams[0]?.from ?? 0, holeSpacing(design));
}

const boltHeight = ({ shelfHeights }: RackDesign): number => shelfHeights[0]! - RACK_PARTS.shelfEdge / 2;

function boltGeometry(x: number, up: number, front: number): BufferGeometry[] {
  const disc = (radius: number, thickness: number, sides: number, from: number): BufferGeometry =>
    new CylinderGeometry(radius, radius, thickness, sides).rotateX(Math.PI / 2).translate(x, up, from + thickness / 2);
  return [disc(0.0095, 0.0015, 14, front), disc(0.0075, 0.005, 6, front + 0.0015)];
}

/**
 * Lays the hole pattern along each part, with the first hole at `start`. The
 * thin edges use the solid border of the pattern, so holes don't cut into them.
 */
function withHoles(
  geometry: BufferGeometry,
  boxes: Box[],
  along: 'up' | 'y',
  start: number,
  spacing: number,
): BufferGeometry {
  const { position, normal, uv } = geometry.attributes;
  const cornersPerBox = position!.count / boxes.length;
  for (let i = 0; i < position!.count; i++) {
    const box = boxes[Math.floor(i / cornersPerBox)]!;
    const [x, up, y] = [position!.getX(i), position!.getY(i), position!.getZ(i)];
    const distance = (along === 'up' ? up : y) - start;

    // The side of the steel that is as wide as the post, and faces outwards.
    const thin = Math.min(box.width, box.depth, box.height);
    const flat =
      (Math.abs(normal!.getX(i)) > 0.5 && box.width === thin) ||
      (Math.abs(normal!.getY(i)) > 0.5 && box.height === thin) ||
      (Math.abs(normal!.getZ(i)) > 0.5 && box.depth === thin);
    const across =
      along === 'up'
        ? box.depth === thin ? (x - box.x) / box.width : (y - box.y) / box.depth
        : box.width === thin ? (up - box.up) / box.height : (x - box.x) / box.width;
    uv!.setXY(i, flat ? across : 0, distance / spacing + 0.5);
  }
  return geometry;
}
