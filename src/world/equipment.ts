import { DoubleSide, Group, MeshStandardMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import type { Equipment } from '../layout/equipment.ts';
import type { ObjectType } from '../layout/types.ts';
import { drawCarton, drawKraft, drawSign } from '../products/carton-art.ts';
import { categoryOf, productById } from '../products/catalogue.ts';
import { loadFonts, type Pen } from '../products/pen.ts';
import { createEquipmentModel } from './equipment-models.ts';
import { createInstances, printed, printSheets } from './instances.ts';
import type { Quality } from './quality.ts';

const ROUGHNESS = { plastic: 0.42, paper: 0.88 } as const;

/** What is printed on a thing, if anything. Things with the same `key` share one print. */
interface Print {
  key: string;
  text: string;
  draw: (pen: Pen, size: number) => void;
}

/** Draws the crates, cartons, trays, stools and signs, with one mesh for each type. */
export async function createEquipment(
  equipment: Equipment[],
  types: Record<string, ObjectType>,
  quality: Quality,
): Promise<Group> {
  const group = new Group();
  group.name = 'equipment';
  const prints = new Map(equipment.flatMap((each) => printOf(each) ?? []).map((print) => [print.key, print]));
  const sheets = [...prints.keys()];
  await loadFonts([...prints.values()].map(({ text }) => text).join(''));
  const paper = new MeshStandardNodeMaterial({ roughness: ROUGHNESS.paper, side: DoubleSide });
  if (sheets.length > 0) paper.colorNode = printed(printSheets([...prints.values()].map(({ draw }) => draw), quality));

  for (const [name, own] of Map.groupBy(equipment, ({ type }) => type)) {
    const type = types[name]!;
    const model = createEquipmentModel(name, type, quality.smallParts);
    const ownPrints = own.flatMap((each) => printOf(each)?.key ?? []);
    group.add(
      ownPrints.length > 0
        ? createInstances(name, model, paper, own, ownPrints.map((key) => sheets.indexOf(key)))
        : createInstances(name, model, new MeshStandardMaterial({ color: type.colour, roughness: ROUGHNESS.plastic }), own),
    );
  }
  return group;
}

function printOf({ type, size, holds, place }: Equipment): Print | undefined {
  if (holds) {
    const product = productById(holds.product);
    return {
      key: `${type} ${holds.product} ${holds.count}`,
      text: `${product.brand}${product.name}${product.net}QTY ×0123456789`.toUpperCase() + product.name,
      draw: (pen, pixels) => drawCarton(pen, product, holds.count, size, pixels),
    };
  }
  if (type === 'paper-sign') {
    const title = categoryOf(place!) ?? 'Empty';
    return { key: `sign ${place}`, text: `${title}${place}`, draw: (pen, pixels) => drawSign(pen, title, place!, size, pixels) };
  }
  if (type === 'cardboard-tray') return { key: 'cardboard', text: '', draw: drawKraft };
  return undefined;
}
