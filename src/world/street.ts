import {
  BoxGeometry, type BufferGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, PlaneGeometry,
  QuadraticBezierCurve3, SRGBColorSpace, TubeGeometry, Vector3,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { turnTowards } from '../layout/front.ts';
import { SHOPS, streetOf, type Board, type Street } from '../layout/street.ts';
import type { Layout, Position } from '../layout/types.ts';
import { fill, inkOn, loadFonts, write, type Pen } from '../products/pen.ts';
import { seededRandom } from '../random.ts';

/** The share of the sky's light that reaches each side. Walls also get some back from the ground. */
const SHADES = { up: 1, across: 0.62, along: 0.48, down: 0.22 } as const;
/** The print of all the boards: one row for each shop. */
const BOARDS = { width: 512, row: 80 } as const;

/**
 * Draws the street. It is only seen from a distance and nothing in it moves, so
 * its shading is drawn into its colours, and it needs no light of its own.
 * `daylight` is how bright something white is under the open sky.
 */
export async function createStreet(layout: Layout, daylight: number): Promise<Group> {
  const street = streetOf(layout);
  const group = new Group();
  group.name = 'street';
  const plain = new MeshBasicMaterial({ vertexColors: true, color: new Color().setScalar(daylight) });
  group.add(new Mesh(mergeGeometries([...street.parts.map(({ x, y, up, width, depth, height, colour }) =>
    shaded(new BoxGeometry(width, height, depth).translate(x + width / 2, up + height / 2, y + depth / 2), colour)), ...roundThings(street)]), plain));
  await loadFonts(SHOPS.map(({ title, local }) => title + local).join(''));
  const map = new CanvasTexture(drawBoards());
  map.colorSpace = SRGBColorSpace;
  group.add(new Mesh(mergeGeometries(street.boards.map(boardGeometry)), new MeshBasicMaterial({ map, color: new Color().setScalar(daylight * SHADES.across * 0.8) })));
  return group;
}

/** Colours a model as it looks under an even, bright sky. */
function shaded(model: BufferGeometry, colour: string): BufferGeometry {
  const flat = model.index ? model.toNonIndexed() : model;
  const { normal } = flat.attributes;
  const paint = new Color(colour);
  const { up, across, along, down } = SHADES;
  const colours = Array.from({ length: normal!.count }, (_, i) => {
    const [x, y, z] = [normal!.getX(i), normal!.getY(i), normal!.getZ(i)];
    return paint.clone().multiplyScalar(x * x * across + z * z * along + y * y * (y > 0 ? up : down)).toArray();
  });
  flat.setAttribute('color', new Float32BufferAttribute(colours.flat(), 3));
  flat.deleteAttribute('uv');
  return flat;
}

function roundThings({ tanks, trees, cables }: Street): BufferGeometry[] {
  const random = seededRandom('leaves');
  const at = ({ x, y, up }: Position): Vector3 => new Vector3(x, up, y);
  return [
    ...tanks.map(({ x, y, up, radius, height }) => shaded(new CylinderGeometry(radius * 0.8, radius, height, 14).translate(x, up + height / 2, y), '#232427')),
    ...trees.map(({ radius, ...place }) => {
      const crown = new IcosahedronGeometry(radius, 4);
      const { position } = crown.attributes;
      // Corners that are in the same place have to stay together.
      const moved = new Map<string, number>();
      for (let i = 0; i < position!.count; i++) {
        const corner = new Vector3().fromBufferAttribute(position as never, i);
        const key = corner.toArray().map((value) => value.toFixed(3)).join();
        if (!moved.has(key)) moved.set(key, 0.84 + random() * 0.32);
        position!.setXYZ(i, ...corner.multiplyScalar(moved.get(key)!).toArray());
      }
      // It keeps the directions of the ball that it was made from, so it looks soft instead of cut from stone.
      return shaded(crown.translate(...at(place).toArray()), ['#35452b', '#3d4e30', '#2e3d26'][Math.floor(random() * 3)]!);
    }),
    ...cables.map(({ from, to, sag }) => {
      const middle = at(from).add(at(to)).multiplyScalar(0.5);
      middle.y -= 2 * sag;
      return shaded(new TubeGeometry(new QuadraticBezierCurve3(at(from), middle, at(to)), 14, 0.014, 4), '#1c1d20');
    }),
  ];
}

function boardGeometry({ x, y, up, facing, width, height, shop }: Board): BufferGeometry {
  const plane = new PlaneGeometry(width, height);
  const row = SHOPS.indexOf(shop);
  const { uv } = plane.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setY(i, 1 - (row + 1 - uv!.getY(i)) / SHOPS.length);
  return plane.rotateY(turnTowards(facing)).translate(x, up, y);
}

function drawBoards(): HTMLCanvasElement {
  const { width, row } = BOARDS;
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, row * SHOPS.length];
  const pen: Pen = canvas.getContext('2d')!;
  SHOPS.forEach(({ title, local, colour }, i) => {
    const y = i * row;
    fill(pen, colour, { x: 0, y, width, height: row });
    write(pen, title, { x: width * 0.04, y: y + row * 0.06, width: width * 0.92, height: row * 0.52 }, { colour: inkOn(colour), weight: 800 });
    write(pen, local, { x: width * 0.2, y: y + row * 0.56, width: width * 0.6, height: row * 0.38 }, { colour: inkOn(colour), weight: 700 });
  });
  return canvas;
}
