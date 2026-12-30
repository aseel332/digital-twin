import type { Equipment } from '../layout/equipment.ts';
import { pigeonholeCode } from '../layout/pigeonholes.ts';
import type { Batch, Handling, Size } from '../layout/types.ts';
import { isClosedBag, itemsIn, orderBy } from '../orders/orders.ts';
import { fillOf, wholeOf } from '../parcels/loads.ts';
import { mixOf, PARCEL_KINDS } from '../parcels/parcels.ts';
import type { Parcel } from '../parcels/types.ts';
import { packOf, productById } from '../products/catalogue.ts';
import { balanceOn, equipmentGrasps, graspsOn, handsNeeded, type Grasp } from '../products/handling.ts';
import { gripBetween } from '../products/measurements.ts';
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

/** The parcel, packed crate or bag that an item is or lies in, to open by itself. */
export function containerAround(item: Item, equipment: Equipment[]): string | undefined {
  if (item.parcel) return item.parcel.id;
  const around = isUnit(item) ? equipment.find(({ id }) => id === item.location) : item;
  return around && (around.parcel || around.fill || isClosedBag(around.type)) ? around.id : undefined;
}

function productDetails(unit: Unit): Details {
  const { id, product, location, on, piece, parcel } = unit;
  const { brand, name, localName, barcode, category, net, price, size, weight, holds } = product;
  const pack = packOf(product);
  const item = (unitId: string): string => `item ${unitId.split('/')[1]}`;
  return {
    title: `${brand} ${name}`,
    localName,
    facts: [
      ...(parcel ? amongParcels(parcel) : [['Place', `${location}, ${item(id)}${on.length > 0 ? `, on top of ${listed(on.map(item))}` : ''}`]] as [string, string][]),
      ['Category', category],
      ['Barcode', barcode],
      ['Price', `₹${price} for ${net}`],
      ['Packaging', pack.name],
      ...holding(holds),
      ['Size', inWords(piece ? scaled(size, piece.scale) : size)],
      ['Weight', weigh(piece ? weight * piece.scale ** 3 : weight)],
      ['Balance point', piece ? 'In its middle' : `${inMillimetres(balanceOn(unit).up)} mm above its base`],
      ['Grip', gripsOf(pack.surface, parcel)],
      ['Handling', careNeeded(handsNeeded(product), pack)],
    ],
    grasps: graspsOn(unit).map((grasp) => ({ way: grasp.way, text: describe(grasp) })),
  };
}

function equipmentDetails(equipment: Equipment): Details {
  const { id, type, name, place, holds, fill, order, pigeonhole, parcel, size, handling } = equipment;
  const { weight, balance } = wholeOf(equipment);
  const grasps = equipmentGrasps(equipment);
  return {
    title: name,
    facts: [
      ...(parcel ? amongParcels(parcel) : [['Place', place ?? pigeonhole ?? id]] as [string, string][]),
      ...holding(holds),
      ...(order && isClosedBag(type) ? holdingOrder(order) : []),
      ...packedWith(fill),
      ['Size', inWords(size)],
      ['Weight', weigh(weight)],
      ['Balance point', `${inMillimetres(balance)} mm above its base`],
      ['Grip', gripsOf(handling.surface, parcel)],
      ['Handling', careNeeded(grasps[0]?.way === 'two hands' ? 2 : 1, handling)],
    ],
    grasps: grasps.map((grasp) => ({ way: grasp.way, text: describe(grasp) })),
  };
}

/** Where a parcel is among the others, which decides what has to be moved first. */
function amongParcels({ id, kind, on, under, trolley, alone }: Parcel): [string, string][] {
  const parcel: [string, string] = ['Parcel', `${PARCEL_KINDS[kind]}, ${id}`];
  if (alone) return [parcel];
  return [
    parcel,
    ['Rests on', on.length > 0 ? listed(on) : trolley ? 'The trolley' : 'The floor of the truck'],
    ['On top of it', under.length > 0 ? listed(under) : 'Nothing, so it can be lifted'],
  ];
}

/** How well something grips what it usually stands on: a shelf, or the floor of a truck and other parcels. */
function gripsOf(surface: string, parcel: Parcel | undefined): string {
  const under = parcel ? [parcel.trolley ? 'rubber' : 'wood', 'plastic', 'cardboard'] : ['metal'];
  return listed(under.map((other) => `${gripBetween(surface, other).grip} on ${other}`));
}

function packedWith(fill: string | undefined): [string, string][] {
  if (!fill) return [];
  const { mix, order, products, items } = fillOf(fill);
  const kinds = products.length === 1 ? '1 product' : `${products.length} products`;
  return [['Packed with', `${mix ? mixOf(mix).name : `Order ${order}`}: ${items.length} items, ${kinds}`]];
}

function holdingOrder(number: string): [string, string][] {
  const order = orderBy(number);
  return [['Holds', `Order ${number}: ${itemsIn(order)} items for pigeonhole ${pigeonholeCode(order.pigeonhole)}`]];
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

/** Fills the panel, or hides it when nothing is selected. `link` opens the parcel or bag by itself. */
export function showDetails(panel: HTMLElement, details: Details | undefined, link?: { text: string; href: string }): void {
  panel.hidden = !details;
  if (!details) {
    // Otherwise the link would still be there for the O key.
    panel.replaceChildren();
    return;
  }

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
  const open = make('a', link?.text);
  open.id = 'open-container';
  if (link) open.href = link.href;
  panel.replaceChildren(make('h2', details.title), localName, facts, make('h3', 'Ways to hold it'), grasps, ...(link ? [open] : []));
}
