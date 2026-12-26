import { packOf } from '../products/catalogue.ts';
import { balancePoint, graspsFor, handsNeeded, type Grasp } from '../products/handling.ts';
import type { Unit } from '../products/stock.ts';

export interface Details {
  title: string;
  localName: string;
  facts: [name: string, value: string][];
  grasps: { way: Grasp['way']; text: string }[];
}

/** Everything the store knows about one item, in words. */
export function detailsOf({ id, product, location, on }: Unit): Details {
  const { brand, name, localName, barcode, category, net, price, size, weight } = product;
  const pack = packOf(product);
  const item = (unitId: string): string => `item ${unitId.split('/')[1]}`;
  const handling = [
    handsNeeded(product) === 1 ? 'One hand' : 'Two hands',
    ...(pack.fragile ? ['fragile'] : []),
    ...(pack.upright ? ['keep upright'] : []),
    pack.carries > 0 ? `can carry ${pack.carries} kg` : 'nothing on top',
  ];
  return {
    title: `${brand} ${name}`,
    localName,
    facts: [
      ['Place', `${location}, ${item(id)}${on.length > 0 ? `, on top of ${listed(on.map(item))}` : ''}`],
      ['Category', category],
      ['Barcode', barcode],
      ['Price', `₹${price} for ${net}`],
      ['Packaging', pack.name],
      ['Size', `${[size.width, size.depth, size.height].map(inMillimetres).join(' × ')} mm`],
      ['Weight', weight < 1 ? `${Math.round(weight * 1000)} g` : `${weight.toFixed(2)} kg`],
      ['Balance point', `${inMillimetres(balancePoint(product).up)} mm above its base`],
      ['Friction', `${pack.friction} on steel`],
      ['Handling', handling.join(', ')],
    ],
    grasps: graspsFor(product).map((grasp) => ({ way: grasp.way, text: describe(grasp) })),
  };
}

function describe({ way, on, opening }: Grasp): string {
  if (way === 'suction') return `Suction on the ${on}`;
  return opening === undefined ? `Pinch the ${on}` : `Pinch the ${on}, ${inMillimetres(opening)} mm apart`;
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
  const facts = make('dl');
  facts.append(...details.facts.flatMap(([name, value]) => [make('dt', name), make('dd', value)]));
  const grasps = make('ul');
  grasps.append(
    ...details.grasps.map(({ way, text }) => {
      const line = make('li', text);
      line.className = way;
      return line;
    }),
  );
  panel.replaceChildren(make('h2', details.title), localName, facts, make('h3', 'Ways to hold it'), grasps);
}
