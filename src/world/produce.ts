import { type BufferGeometry, Color, DataTexture, DoubleSide, FloatType, MeshStandardNodeMaterial, type Node, RGBAFormat } from 'three/webgpu';
import { attribute, float, fract, fwidth, hash, int, ivec2, min, mix, smoothstep, textureLoad, uv, varying, vec3 } from 'three/tsl';
import { heapsOf, sheetNumberOf } from '../products/catalogue.ts';
import { SHEET_COLUMNS, SHEET_PIXELS } from '../products/heaps.ts';
import type { Item, Unit } from '../products/stock.ts';
import type { Product } from '../products/types.ts';
import { Copies, placed, sheetOf } from './copies.ts';
import { printed, printSheets } from './prints.ts';
import type { Quality } from './quality.ts';
import { onlyInColdRooms } from './reflections.ts';

/** The strands of a net: how many run around it and along it, and how wide they are compared with the holes. */
const NET = { around: 22, along: 9, strand: 0.1 } as const;
/** How much lighter or darker, and redder or greener, one piece can be than the next. */
const VARIETY = { light: 0.2, warm: 0.07 } as const;

/**
 * Loose fruit and vegetables. Each kind has its own models, and all of them
 * share their materials. `film` is what clear bags are made of.
 */
export async function createProduce(
  units: Unit[],
  models: Map<string, BufferGeometry>,
  film: MeshStandardNodeMaterial,
  spotOf: (item: Item) => number,
  { produceLevels, printSize, textureSharpness }: Quality,
): Promise<Copies[]> {
  const kinds = [...Map.groupBy(units, ({ product }) => product)];
  const photo = await loadPhoto();
  const draw = kinds.map(([product]) => (pen: CanvasRenderingContext2D, size: number): void => {
    const { x, y } = placeOnPhoto(product);
    pen.drawImage(photo, x, y, SHEET_PIXELS, SHEET_PIXELS, 0, 0, size, size);
  });
  const prints = printSheets(draw, printSize, textureSharpness);
  photo.close();

  // A row for each kind: the colour of its net, and how rough its skin is.
  const looks = kinds.flatMap(([product]) => [...new Color(product.colours.accent).toArray(), heapsOf(product).roughness]);
  const table = new DataTexture(Float32Array.from(looks), 1, kinds.length, RGBAFormat, FloatType);
  table.needsUpdate = true;
  const look = varying(textureLoad(table, ivec2(int(0), int(sheetOf))));

  // Leaves are flat, and are seen from both sides.
  const skin = onlyInColdRooms(new MeshStandardNodeMaterial({ side: DoubleSide }));
  skin.positionNode = placed();
  skin.colorNode = printed(prints).mul(tint());
  skin.roughnessNode = look.a;

  const covers = { film, net: netMaterial(look.rgb) };
  return kinds.flatMap(([product, items], sheet) => {
    const { cover } = heapsOf(product);
    const levels = (suffix = ''): BufferGeometry[] =>
      produceLevels.map((level) => {
        const name = `${product.id}/${level}${suffix}`;
        const model = models.get(name);
        if (!model) throw new Error(`"${name}" is missing from produce.glb`);
        return model;
      });
    const shared = { items, spotOf, look: () => ({ sheet }) };
    return [
      new Copies(product.id, { ...shared, levels: levels(), material: skin }),
      ...(cover ? [new Copies(`${product.id} ${cover}`, { ...shared, levels: levels(`/${cover}`), material: covers[cover] })] : []),
    ];
  });
}

async function loadPhoto(): Promise<ImageBitmap> {
  const response = await fetch(`${import.meta.env.BASE_URL}textures/produce.webp`);
  if (!response.ok) throw new Error(`produce.webp did not load (${response.status})`);
  return createImageBitmap(await response.blob());
}

/** The top left corner of a kind's own part of produce.webp, in pixels. */
function placeOnPhoto(product: Product): { x: number; y: number } {
  const index = sheetNumberOf(product);
  return { x: (index % SHEET_COLUMNS) * SHEET_PIXELS, y: Math.floor(index / SHEET_COLUMNS) * SHEET_PIXELS };
}

/** No two pieces have quite the same colour. */
function tint(): Node<'vec3'> {
  const place = attribute<'vec4'>('place', 'vec4');
  const random = (seed: number): Node<'float'> => hash(place.x.mul(7919).add(place.y.mul(104729)).add(place.z.mul(1299709)).add(seed)).sub(0.5);
  const warm = random(17).mul(VARIETY.warm);
  return varying(vec3(warm.add(1), 1, warm.oneMinus()).mul(random(3).mul(VARIETY.light).add(1)));
}

/** Diamond holes between coloured plastic strands, which blur into a haze further away. */
function netMaterial(colour: Node<'vec3'>): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ transparent: true, side: DoubleSide, depthWrite: false, roughness: 0.5 });
  const [around, along] = [uv().x.mul(NET.around), uv().y.mul(NET.along)];
  const strand = (across: Node<'float'>): Node<'float'> => {
    const distance = fract(across).sub(0.5).abs();
    const pixel = fwidth(across).max(0.0001);
    const sharp = smoothstep(pixel.mul(0.5).add(NET.strand / 2), float(NET.strand / 2).sub(pixel.mul(0.5)), distance);
    return mix(sharp, float(NET.strand), smoothstep(0.25, 0.7, pixel));
  };
  const [one, other] = [strand(around.add(along)), strand(around.sub(along))];
  material.positionNode = placed();
  material.colorNode = colour;
  material.opacityNode = min(one.add(other), 1);
  return material;
}
