import { BoxGeometry, type BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isSideways } from '../layout/front.ts';
import { pigeonholeBoards, type PigeonholeRack } from '../layout/pigeonholes.ts';
import type { Box } from '../layout/types.ts';

/** White laminated board. */
const BOARD = '#dedbd2';
/** How much darker it is in the middle, where less light gets in, and how finely that is drawn. */
const SHADE = { most: 0.38, steps: 4 } as const;

/** Draws the boards of the racks for packed orders. Their labels are drawn with those of the shelves. */
export function createPigeonholes(racks: PigeonholeRack[]): Mesh {
  const boards = racks.flatMap((rack) => pigeonholeBoards(rack).map((board) => boardGeometry(board, rack)));
  const mesh = new Mesh(mergeGeometries(boards), new MeshStandardMaterial({ color: BOARD, vertexColors: true, roughness: 0.5 }));
  mesh.name = 'pigeonholes';
  return mesh;
}

function boardGeometry({ x, y, up, width, depth, height }: Box, { box, facing }: PigeonholeRack): BufferGeometry {
  const along = isSideways(facing) ? 'x' : 'z';
  const model = new BoxGeometry(width, height, depth, along === 'x' ? SHADE.steps : 1, 1, along === 'z' ? SHADE.steps : 1)
    .translate(x + width / 2, up + height / 2, y + depth / 2);
  const [middle, half] = along === 'x' ? [box.x + box.width / 2, box.width / 2] : [box.y + box.depth / 2, box.depth / 2];
  const { position } = model.attributes;
  const shades = Array.from({ length: position!.count }, (_, i) => {
    const off = Math.abs((along === 'x' ? position!.getX(i) : position!.getZ(i)) - middle) / half;
    return new Color().setScalar(1 - SHADE.most * (1 - off ** 2)).toArray();
  });
  return model.setAttribute('color', new Float32BufferAttribute(shades.flat(), 3));
}
