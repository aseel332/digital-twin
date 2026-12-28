import data from '../../data/loads.json' with { type: 'json' };
import type { Equipment } from '../layout/equipment.ts';
import { centreOf } from '../layout/geometry.ts';
import { combined, turnedBy, turnPoint, UPRIGHT } from '../layout/rotation.ts';
import { STORE_LAYOUT } from '../layout/store-layout.ts';
import type { Box, ObjectType, Position, Rotation, Size } from '../layout/types.ts';
import { isClosedBag, orderBy, weightOf } from '../orders/orders.ts';
import { flatPacketsOf, packetScale, packOf, productById } from '../products/catalogue.ts';
import type { Unit } from '../products/stock.ts';
import type { Product } from '../products/types.ts';
import { goodsIn, together, unitAt } from './goods.ts';
import { sortOf } from './parcels.ts';
import { readItem } from './saved.ts';
import type { LoadList, Parcel, SavedFill } from './types.ts';

const LIST = data as LoadList;

export function fillOf(name: string): SavedFill {
  const fill = LIST.fills[name];
  if (!fill) throw new Error(`There is no crate "${name}" in data/loads.json. Run "npm run truck"`);
  return fill;
}

/**
 * One of the saved loads of a pattern, on the floor of a truck or on a
 * trolley. Seeds beyond the last saved one start again at the first.
 */
export function parcelsOn(floor: Box, pattern: string, seed: number, types: Record<string, ObjectType>, trolley?: string): Parcel[] {
  const loads = LIST.loads[pattern];
  if (!loads) throw new Error(`There is no load "${pattern}" in data/loads.json. Run "npm run truck"`);
  const { sorts, parcels } = loads[(seed - 1) % loads.length]!;
  const middle = { ...centreOf(floor), up: floor.up };
  const counts = new Map<string, number>();
  const settled = parcels.map(readItem).map(({ index, look, place, rotation, on }) => {
    const { sort, fill } = sorts[index]!;
    const number = (counts.get(sort) ?? 0) + 1;
    counts.set(sort, number);
    const id = `${trolley ? `${trolley}-` : ''}${sort}-${number}`;
    return { id, sort, kind: sortOf(sort).kind, ...(fill && { fill }), look, place: moved(middle, place), rotation, on };
  });
  const boxes = settled.map((parcel) => boundsOf(parcel, types));
  return settled.map((parcel, i) => ({
    ...parcel,
    on: parcel.on.map((below) => settled[below]!.id),
    under: settled.filter(({ on }) => on.includes(i)).map(({ id }) => id),
    // People can walk around a trolley, and look at it from every side.
    exposed: trolley !== undefined || isExposed(boxes[i]!, boxes.filter((_, other) => other !== i)),
    ...(trolley && { trolley }),
  }));
}

/** The space that a parcel takes up, however it lies. */
export function boundsOf({ sort, look, place, rotation }: Pick<Parcel, 'sort' | 'look' | 'place' | 'rotation'>, types: Record<string, ObjectType>): Box {
  const { type, product } = sortOf(sort);
  const { low, high } = product ? extentsOf(productById(product), look) : aroundBase(types[type!]!.size);
  const corners = [low.x, high.x].flatMap((x) => [low.y, high.y].flatMap((y) => [low.up, high.up].map((up) => turnPoint(rotation, { x, y, up }))));
  const from = (axis: keyof Position): number => Math.min(...corners.map((corner) => corner[axis]));
  const long = (axis: keyof Position): number => Math.max(...corners.map((corner) => corner[axis])) - from(axis);
  return { x: place.x + from('x'), y: place.y + from('y'), up: place.up + from('up'), width: long('x'), depth: long('y'), height: long('up') };
}

/** Sacks lie on their backs in a shape of their own. Everything else stands on its base. */
function extentsOf(product: Product, look: number): { low: Position; high: Position } {
  if (packOf(product).shape !== 'packet') return aroundBase(product.size);
  const { low, high } = flatPacketsOf(product)[look]!;
  const { width, depth, height } = packetScale(product);
  const scaled = ({ x, y, up }: Position): Position => ({ x: x * width, y: y * depth, up: up * height });
  return { low: scaled(low), high: scaled(high) };
}

function aroundBase({ width, depth, height }: Size): { low: Position; high: Position } {
  return { low: { x: -width / 2, y: -depth / 2, up: 0 }, high: { x: width / 2, y: depth / 2, up: height } };
}

/** How close something has to be to a crate to hide what is in it, and how much of it may still show. */
const NEAR = { above: 0.12, behind: 0.3 } as const;
const SHOWS = 0.12;
const CHECKS = [0.1, 0.3, 0.5, 0.7, 0.9];

/** Whether its top, or the side that faces the door at the high end of x, is not covered by other parcels. */
function isExposed(box: Box, others: Box[]): boolean {
  const { x, y, up, width, depth, height } = box;
  const [end, top] = [x + width, up + height];
  const above = others.filter((each) => each.up > top - 0.05 && each.up < top + NEAR.above);
  const behind = others.filter((each) => each.x > end - 0.05 && each.x < end + NEAR.behind);
  const within = (value: number, from: number, size: number): boolean => value >= from && value <= from + size;
  const open = (isCovered: (first: number, second: number) => boolean): number =>
    CHECKS.flatMap((first) => CHECKS.filter((second) => !isCovered(first, second))).length / CHECKS.length ** 2;
  return (
    open((i, j) => above.some((each) => within(x + i * width, each.x, each.width) && within(y + j * depth, each.y, each.depth))) > SHOWS ||
    open((i, j) => behind.some((each) => within(y + i * depth, each.y, each.depth) && within(up + j * height, each.up, each.height))) > SHOWS
  );
}

/** Something that crates are packed into: where the middle of its base is, and how it lies. */
interface Container {
  id: string;
  place: Position;
  rotation: Rotation;
}

/** Everything in a crate or box, however it lies. */
export function unitsIn({ id, place, rotation }: Container, fill: string, { inside }: ObjectType): Unit[] {
  const { products, items } = fillOf(fill);
  return items.map(readItem).map((item, i) => {
    const lifted = { ...item.place, up: item.place.up + inside!.up };
    return {
      ...unitAt(productById(products[item.index]!), item.look, moved(place, turnPoint(rotation, lifted)), combined(rotation, item.rotation)),
      ...{ id: `${id}/${i + 1}`, location: id, on: item.on.map((below) => `${id}/${below + 1}`) },
    };
  });
}

/** A sack or pack of bottles that travels by itself. */
export function unitOf(parcel: Parcel): Unit {
  const { id, sort, look, place, rotation, on } = parcel;
  return { ...unitAt(productById(sortOf(sort).product!), look, place, rotation), id, location: id, on, parcel };
}

function moved(by: Position, { x, y, up }: Position): Position {
  return { x: by.x + x, y: by.y + y, up: by.up + up };
}

/** The products that a truck brought, and what lies in open crates. Leaves out what nobody can see. */
export function deliveredUnits({ equipment, sacks }: { equipment: Equipment[]; sacks: Parcel[] }, types: Record<string, ObjectType>): Unit[] {
  return [
    ...sacks.map(unitOf),
    ...equipment.flatMap(({ id, type, fill, parcel, x, y, up, turn, rotation = turnedBy(UPRIGHT, turn) }) => {
      const own = types[type]!;
      const visible = own.inside && !own.opens && (parcel?.exposed ?? true);
      return fill && visible ? unitsIn({ id, place: { x, y, up }, rotation }, fill, own) : [];
    }),
  ];
}

/** The weight of a crate, carton or anything else with everything in it, and the height of its balance point. */
export function wholeOf({ handling, holds, fill, order, type, size }: Equipment): { weight: number; balance: number } {
  const own = { weight: handling.weight, balance: size.height * handling.balance };
  const goods = fill ? goodsIn(fillOf(fill)) : undefined;
  if (goods) return together(own, { weight: goods.weight, balance: STORE_LAYOUT.types[type]!.inside!.up + goods.balance });
  // Nothing is known about how the products lie in closed cartons and bags.
  const unseen = order && isClosedBag(type) ? weightOf(orderBy(order)) : holds ? holds.count * productById(holds.product).weight : 0;
  return together(own, { weight: unseen, balance: own.balance });
}
