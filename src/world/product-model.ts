import { BoxGeometry, type BufferGeometry, Color, Float32BufferAttribute, LatheGeometry, Vector2 } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { packOf } from '../products/catalogue.ts';
import { CAN_LID, NECK, TUB } from '../products/handling.ts';
import { LABEL_BAND, printLayout, type Panel } from '../products/print-layout.ts';
import type { Product } from '../products/types.ts';

const TIN = '#c4c8cb';
const ROUGHNESS = { print: 0.5, plastic: 0.32, glass: 0.12, metal: 0.3 } as const;

/** A ring around the pack: its radius and height, both as a share of the pack's. */
type Ring = readonly [radius: number, up: number];

/**
 * One product standing in the middle of the floor, with its front towards
 * higher y. Besides the usual, each corner has a `finish`: 1 where the print
 * shows and 0 where the plain colour does, and then how rough it is.
 */
export function createProductModel(product: Product, sides: number): BufferGeometry {
  const { shape } = packOf(product);
  if (shape === 'box') return boxModel(product);
  if (shape === 'packet') throw new Error(`"${product.id}" is soft, so its models come from packets.glb`);

  const { main, body = TIN, cap = TIN } = product.colours;
  const { from, to } = LABEL_BAND[shape];
  const glass = product.pack.startsWith('glass');
  const shiny = glass ? ROUGHNESS.glass : ROUGHNESS.plastic;
  const lathe = new Lathe(product, sides);
  const neck = NECK.width / product.size.width;

  switch (shape) {
    case 'bottle':
      return lathe.model([
        lathe.plain(body, shiny, [[0, 0], [0.9, 0], [1, 0.02], [1, from]]),
        lathe.label([1, from], [1, to]),
        lathe.plain(body, shiny, [[1, to], [0.98, 0.65], [0.86, 0.73], [0.55, 0.81], [neck, 0.85], [neck, 0.91]]),
        lathe.plain(cap, ROUGHNESS.plastic, [[neck * 1.18, 0.9], [neck * 1.18, 0.99], [neck, 1], [0, 1]]),
      ]);
    case 'can':
      return lathe.model([
        lathe.plain(TIN, ROUGHNESS.metal, [[0, 0.01], [0.88, 0.01], [0.92, 0], [0.96, 0], [1, from]]),
        lathe.label([1, from], [1, to]),
        lathe.plain(cap, ROUGHNESS.metal, [[1, to], [0.96, 1], [0.92, 1], [0.89, CAN_LID], [0, CAN_LID]]),
      ]);
    case 'jar':
      return lathe.model([
        lathe.plain(body, shiny, [[0, 0], [0.92, 0], [1, 0.03], [1, from]]),
        lathe.label([1, from], [1, to]),
        lathe.plain(body, shiny, [[1, to], [0.99, 0.75], [0.9, 0.81]]),
        lathe.plain(cap, glass ? ROUGHNESS.metal : ROUGHNESS.plastic, [[0.95, 0.81], [0.95, 0.985], [0.92, 1], [0, 1]]),
      ]);
    case 'tub':
      return lathe.model([
        lathe.plain(main, ROUGHNESS.plastic, [[0, 0], [0.8, 0], [TUB.bottom, from]]),
        lathe.label([TUB.bottom, from], [TUB.top, to]),
        lathe.plain(cap, ROUGHNESS.plastic, [[TUB.top, to], [1, 0.86], [1, 0.98], [0.97, 1]]),
        lathe.lid(0.97),
      ]);
  }
}

function boxModel(product: Product): BufferGeometry {
  const { width, depth, height } = product.size;
  const layout = printLayout(product);
  if (layout.kind !== 'box') throw new Error(`"${product.id}" is not a box`);
  const geometry = new BoxGeometry(width, height, depth).translate(0, height / 2, 0);

  // Four corners per face, in this order: right, left, top, bottom, front, back.
  const panels = [layout.side, layout.side, layout.top, layout.top, layout.front, layout.front];
  const { uv } = geometry.attributes;
  for (let i = 0; i < uv!.count; i++) {
    const [across, down] = onPanel(panels[Math.floor(i / 4)]!, uv!.getX(i), 1 - uv!.getY(i));
    uv!.setXY(i, across, down);
  }
  return finished(geometry, product.colours.main, 1, ROUGHNESS.print);
}

/** Makes round shapes for one product, by turning an outline around its middle. */
class Lathe {
  private readonly radius: number;
  private readonly height: number;

  constructor(
    private readonly product: Product,
    private readonly sides: number,
  ) {
    this.radius = product.size.width / 2;
    this.height = product.size.height;
  }

  plain(colour: string, roughness: number, rings: Ring[]): BufferGeometry {
    return finished(this.turn(rings), colour, 0, roughness);
  }

  /** The printed label, with its middle at the front. */
  label(bottom: Ring, top: Ring): BufferGeometry {
    const geometry = this.turn([bottom, top]);
    const layout = printLayout(this.product);
    if (layout.kind !== 'round') throw new Error(`"${this.product.id}" is not round`);
    const { uv } = geometry.attributes;
    for (let i = 0; i < uv!.count; i++) {
      const [across, down] = onPanel(layout.wrap, uv!.getX(i), 1 - uv!.getY(i));
      uv!.setXY(i, across, down);
    }
    return finished(geometry, this.product.colours.main, 1, ROUGHNESS.print);
  }

  /** The flat, printed top of a tub. */
  lid(radius: number): BufferGeometry {
    const geometry = this.turn([[radius, 1], [0, 1]]);
    const layout = printLayout(this.product);
    if (layout.kind !== 'round') throw new Error(`"${this.product.id}" is not round`);
    const { uv, position } = geometry.attributes;
    for (let i = 0; i < uv!.count; i++) {
      const [x, z] = [position!.getX(i) / this.radius, position!.getZ(i) / this.radius];
      const [across, down] = onPanel(layout.lid, 0.5 + x / 2, 0.5 + z / 2);
      uv!.setXY(i, across, down);
    }
    return finished(geometry, this.product.colours.main, 1, ROUGHNESS.print);
  }

  model(parts: BufferGeometry[]): BufferGeometry {
    return mergeGeometries(parts);
  }

  private turn(rings: Ring[]): BufferGeometry {
    const outline = rings.map(([radius, up]) => new Vector2(radius * this.radius, up * this.height));
    // Starts at the back, which puts the middle of the label at the front.
    return new LatheGeometry(outline, this.sides, Math.PI);
  }
}

/** A place on a panel, given from 0 to 1 across and down it, as a place on the whole print. */
export function onPanel({ x, y, width, height }: Panel, across: number, down: number): [number, number] {
  return [x + width * across, y + height * down];
}

function finished(geometry: BufferGeometry, colour: string, printed: 0 | 1, roughness: number): BufferGeometry {
  const { count } = geometry.attributes.position!;
  const repeat = (values: number[]): number[] => Array.from({ length: count }, () => values).flat();
  geometry.setAttribute('color', new Float32BufferAttribute(repeat(new Color(colour).toArray()), 3));
  geometry.setAttribute('finish', new Float32BufferAttribute(repeat([printed, roughness]), 2));
  return geometry;
}
