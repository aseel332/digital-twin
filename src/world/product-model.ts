import { BoxGeometry, type BufferGeometry, Color, Float32BufferAttribute, LatheGeometry, Vector2 } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { packOf, printedProduct } from '../products/catalogue.ts';
import { CAN_LID, NECK, TUB } from '../products/handling.ts';
import { LABEL_BAND, printLayout, type Panel } from '../products/print-layout.ts';
import type { Pack, Product } from '../products/types.ts';

const TIN = '#c4c8cb';
export const ROUGHNESS = { print: 0.5, plastic: 0.32, glass: 0.12, metal: 0.3 } as const;

/** Packs that keep their shape. Soft packets and produce have their own models instead. */
export type HardShape = Exclude<Pack['shape'], 'packet' | 'case' | 'produce'>;

/**
 * What a part of a model shows: one of the three panels of the print, or one of
 * two plain colours. Round packs have their label in place of the front, and
 * their lid in place of the top.
 */
export const PARTS = ['front', 'side', 'top', 'body', 'cap'] as const;
type Part = (typeof PARTS)[number];
/** The parts before this one are printed. */
export const FIRST_PLAIN = PARTS.indexOf('body');

/** A ring around the pack: its radius and height, both as a share of the pack's. */
type Ring = readonly [radius: number, up: number];

/**
 * The model that all products of one shape share. It is a metre in every
 * direction, stands in the middle of the floor and has its front towards higher
 * y. Besides the usual, each corner has the number of its `part`.
 */
export function createPackModel(shape: HardShape, sides: number): BufferGeometry {
  if (shape === 'box') return boxModel();
  const { from, to } = LABEL_BAND[shape];
  const turn = (part: Part, ...rings: Ring[]): BufferGeometry => lathe(part, sides, rings);
  switch (shape) {
    case 'bottle': {
      const neck = NECK.bottle.width;
      return mergeGeometries([
        turn('body', [0, 0], [0.9, 0], [1, 0.02], [1, from]),
        turn('front', [1, from], [1, to]),
        turn('body', [1, to], [0.98, 0.65], [0.86, 0.73], [0.55, 0.81], [neck, 0.85], [neck, 0.91]),
        turn('cap', [neck * 1.18, 0.9], [neck * 1.18, 0.99], [neck, 1], [0, 1]),
      ]);
    }
    case 'water-jar': {
      const neck = NECK['water-jar'].width;
      return mergeGeometries([
        // Three ribs make the thin plastic stiff.
        turn('body', ...[[0, 0], [0.9, 0], [1, 0.03], [1, 0.15], [0.95, 0.165], [1, 0.18], [1, 0.3], [0.95, 0.315], [1, 0.33], [1, from]] as Ring[]),
        turn('front', [1, from], [1, to]),
        turn('body', [1, to], [0.95, 0.645], [1, 0.67], [0.98, 0.73], [0.78, 0.81], [0.3, 0.87], [neck, 0.88], [neck, 0.94]),
        turn('cap', [neck * 1.12, 0.93], [neck * 1.12, 0.995], [neck, 1], [0, 1]),
      ]);
    }
    case 'can':
      return mergeGeometries([
        turn('body', [0, 0.01], [0.88, 0.01], [0.92, 0], [0.96, 0], [1, from]),
        turn('front', [1, from], [1, to]),
        turn('cap', [1, to], [0.96, 1], [0.92, 1], [0.89, CAN_LID], [0, CAN_LID]),
      ]);
    case 'spray':
      return mergeGeometries([
        turn('body', [0, 0.008], [0.9, 0.008], [0.95, 0], [1, from]),
        turn('front', [1, from], [1, to]),
        turn('body', [1, to], [0.94, 0.75], [0.82, 0.765]),
        turn('cap', [0.86, 0.76], [0.86, 0.985], [0.82, 1], [0, 1]),
      ]);
    case 'jar':
      return mergeGeometries([
        turn('body', [0, 0], [0.92, 0], [1, 0.03], [1, from]),
        turn('front', [1, from], [1, to]),
        turn('body', [1, to], [0.99, 0.75], [0.9, 0.81]),
        turn('cap', [0.95, 0.81], [0.95, 0.985], [0.92, 1], [0, 1]),
      ]);
    case 'tub':
      return mergeGeometries([
        turn('body', [0, 0], [0.8, 0], [TUB.bottom, from]),
        turn('front', [TUB.bottom, from], [TUB.top, to]),
        turn('cap', [TUB.top, to], [1, 0.86], [1, 0.98], [0.97, 1]),
        turn('top', [0.97, 1], [0, 1]),
      ]);
  }
}

/** A block of bottles, as tight as the film around it holds them. */
export function createCaseModel({ across, deep }: { across: number; deep: number }, sides: number): BufferGeometry {
  const bottle = createPackModel('bottle', sides).scale(1 / across, 1, 1 / deep);
  return mergeGeometries(
    Array.from({ length: across * deep }, (_, i) =>
      bottle.clone().translate(((i % across) + 0.5) / across - 0.5, 0, (Math.floor(i / across) + 0.5) / deep - 0.5),
    ),
  );
}

/**
 * What tells one product from another of the same shape: four numbers for each
 * of the `PARTS`. Printed ones have their place on the print, and plain ones
 * their colour and roughness.
 */
export function partsOf(sold: Product): number[] {
  const product = printedProduct(sold);
  const { shape } = packOf(product);
  const { main, body = TIN, cap = TIN } = product.colours;
  const glass = product.pack.startsWith('glass');
  const place = ({ x, y, width, height }: Panel): number[] => [x, y, width, height];
  const plain = (colour: string, roughness: number): number[] => [...new Color(colour).toArray(), roughness];

  const layout = printLayout(product);
  if (layout.kind === 'packet') throw new Error(`"${product.id}" is soft, so its models come from packets.glb`);
  const panels =
    layout.kind === 'box' ? [layout.front, layout.side, layout.top] : [layout.wrap, layout.wrap, layout.lid];
  const colours = {
    box: [plain(main, ROUGHNESS.print), plain(main, ROUGHNESS.print)],
    bottle: [plain(body, glass ? ROUGHNESS.glass : ROUGHNESS.plastic), plain(cap, ROUGHNESS.plastic)],
    'water-jar': [plain(body, ROUGHNESS.plastic), plain(cap, ROUGHNESS.plastic)],
    can: [plain(TIN, ROUGHNESS.metal), plain(cap, ROUGHNESS.metal)],
    spray: [plain(TIN, ROUGHNESS.metal), plain(cap, ROUGHNESS.plastic)],
    jar: [
      plain(body, glass ? ROUGHNESS.glass : ROUGHNESS.plastic),
      plain(cap, glass ? ROUGHNESS.metal : ROUGHNESS.plastic),
    ],
    tub: [plain(main, ROUGHNESS.plastic), plain(cap, ROUGHNESS.plastic)],
  };
  return [...panels.flatMap(place), ...colours[shape as HardShape].flat()];
}

function boxModel(): BufferGeometry {
  const geometry = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  // Four corners per face, in this order: right, left, top, bottom, front, back.
  const faces: Part[] = ['side', 'side', 'top', 'top', 'front', 'front'];
  return withParts(geometry, (corner) => faces[Math.floor(corner / 4)]!);
}

/** A round part, made by turning an outline around the middle. Labels have their middle at the front. */
function lathe(part: Part, sides: number, rings: Ring[]): BufferGeometry {
  const outline = rings.map(([radius, up]) => new Vector2(radius / 2, up));
  // Starts at the back, which puts the middle of the label at the front.
  const geometry = new LatheGeometry(outline, sides, Math.PI);
  if (part === 'top') {
    // The lid is seen from above, instead of going around.
    const { uv, position } = geometry.attributes;
    for (let i = 0; i < uv!.count; i++) uv!.setXY(i, 0.5 + position!.getX(i), 0.5 - position!.getZ(i));
  }
  return withParts(geometry, () => part);
}

function withParts(geometry: BufferGeometry, partOf: (corner: number) => Part): BufferGeometry {
  const { uv } = geometry.attributes;
  // Prints start at the top left, so places on them are measured downwards.
  for (let i = 0; i < uv!.count; i++) uv!.setY(i, 1 - uv!.getY(i));
  const parts = Array.from({ length: uv!.count }, (_, corner) => PARTS.indexOf(partOf(corner)));
  return geometry.setAttribute('part', new Float32BufferAttribute(parts, 1));
}
