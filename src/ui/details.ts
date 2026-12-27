import type { Equipment } from '../layout/equipment.ts';
import type { Batch, Handling, Size } from '../layout/types.ts';
import { packOf, productById } from '../products/catalogue.ts';
import { balanceOn, equipmentGrasps, graspsOn, handsNeeded, weightOf, type Grasp } from '../products/handling.ts';
import { isUnit, type Item, type Unit } from '../products/stock.ts';

export interface Details {
  title: string;
  localName?: string;
  facts: [name: string, value: string][];
  grasps: { way: Grasp['way']; text: string }[];
}

/** Everything the store knows about one item, in words. */
export function detailsOf(item: Item): Details {
  return isUnit(item) ? productDetails(item) : equipmentDetails(item);
}

function productDetails(unit: Unit): Details {
  const { id, product, location, on, piece } = unit;
  const { brand, name, localName, barcode, category, net, price, size, weight, holds } = product;
  const pack = packOf(product);
  const item = (unitId: string): string => `item ${unitId.split('/')[1]}`;
  return {
    title: `${brand} ${name}`,
    localName,
    facts: [
      ['Place', `${location}, ${item(id)}${on.length > 0 ? `, on top of ${listed(on.map(item))}` : ''}`],
      ['Category', category],
      ['Barcode', barcode],
      ['Price', `₹${price} for ${net}`],
      ['Packaging', pack.name],
      ...holding(holds),
      ['Size', inWords(piece ? scaled(size, piece.scale) : size)],
      ['Weight', weigh(piece ? weight * piece.scale ** 3 : weight)],
      ['Balance point', piece ? 'In its middle' : `${inMillimetres(balanceOn(unit).up)} mm above its base`],
      ['Friction', `${pack.friction} on steel`],
      ['Handling', careNeeded(handsNeeded(product), pack)],
    ],
    grasps: graspsOn(unit).map((grasp) => ({ way: grasp.way, text: describe(grasp) })),
  };
}

function equipmentDetails(equipment: Equipment): Details {
  const { id, name, place, holds, size, handling } = equipment;
  const grasps = equipmentGrasps(equipment);
  return {
    title: name,
    facts: [
      ['Place', place ?? id],
      ...holding(holds),
      ['Size', inWords(size)],
      ['Weight', weigh(weightOf(equipment))],
      ['Balance point', `${inMillimetres(size.height * handling.balance)} mm above its base`],
      ['Friction', `${handling.friction} on steel`],
      ['Handling', careNeeded(grasps[0]?.way === 'two hands' ? 2 : 1, handling)],
    ],
    grasps: grasps.map((grasp) => ({ way: grasp.way, text: describe(grasp) })),
  };
}

function holding(batch: Batch | undefined): [string, string][] {
  if (!batch) return [];
  const { brand, name, net } = productById(batch.product);
  return [['Holds', `${batch.count} × ${brand} ${name}, ${net}`]];
}

function careNeeded(hands: 1 | 2, { fragile, upright, carries }: Pick<Handling, 'fragile' | 'upright' | 'carries'>): string {
  return [
    hands === 1 ? 'One hand' : 'Two hands',
    ...(fragile ? ['fragile'] : []),
    ...(upright ? ['keep upright'] : []),
    carries > 0 ? `can carry ${carries} kg` : 'nothing on top',
  ].join(', ');
}

function scaled({ width, depth, height }: Size, by: number): Size {
  return { width: width * by, depth: depth * by, height: height * by };
}

function inWords({ width, depth, height }: Size): string {
  return `${[width, depth, height].map(inMillimetres).join(' × ')} mm`;
}

function weigh(kilograms: number): string {
  return kilograms < 1 ? `${Math.round(kilograms * 1000)} g` : `${kilograms.toFixed(2)} kg`;
}

function describe({ way, on, opening = 0 }: Grasp): string {
  if (way === 'suction') return `Suction on the ${on}`;
  if (way === 'two hands') return `Two hands on the ${on}, ${inMillimetres(opening)} mm apart`;
  return opening === 0 ? `Pinch the ${on}` : `Pinch the ${on}, ${inMillimetres(opening)} mm apart`;
}

function listed(words: string[]): string {
  return new Intl.ListFormat('en-GB').format(words);
}

function inMillimetres(metres: number): number {
  return Math.round(metres * 1000);
}

/** Fills the panel, or hides it when nothing is selected. */
export function showDetails(panel: HTMLElement, details: Details | undefined): void {
  panel.hidden = !details;
  if (!details) return;

  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = ''): HTMLElementTagNameMap[K] => {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  };
  const localName = make('p', details.localName);
  localName.lang = 'hi';
  localName.hidden = !details.localName;
  const facts = make('dl');
  facts.append(...details.facts.flatMap(([name, value]) => [make('dt', name), make('dd', value)]));
  const grasps = make('ul');
  grasps.append(
    ...details.grasps.map(({ way, text }) => {
      const line = make('li', text);
      line.className = way.replace(' ', '-');
      return line;
    }),
  );
  panel.replaceChildren(make('h2', details.title), localName, facts, make('h3', 'Ways to hold it'), grasps);
}
