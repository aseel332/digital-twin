import { centreOf } from '../layout/geometry.ts';
import { UPRIGHT } from '../layout/rotation.ts';
import type { StoreNode } from '../layout/tree.ts';
import { isTruck } from '../layout/truck.ts';
import type { Box, Layout } from '../layout/types.ts';
import { productById } from '../products/catalogue.ts';
import { fitsInRows } from '../products/stock.ts';
import { boundsOf, parcelsOn } from './loads.ts';
import { PARCEL_KINDS, sortOf } from './parcels.ts';
import type { Parcel } from './types.ts';

/** Which of the saved loads the trucks and trolleys carry. */
export interface LoadChoice {
  /** For trucks, takes the place of the one in the layout. */
  pattern?: string;
  seed: number;
}

/** How the first truck in the layout is loaded when nothing else is chosen. */
export function usualLoad({ zones, types }: Layout): string {
  return zones.flatMap(({ objects = [] }) => objects).find(({ load, type }) => load && !types[type]!.handling)?.load ?? '';
}

/** The same tree, with parcels in its trucks and on its trolleys. */
export function withLoads(layout: Layout, node: StoreNode, choice: LoadChoice): StoreNode {
  if (node.load && node.inside) {
    const parcels = isTruck(node)
      ? parcelsOn(node.inside, choice.pattern ?? node.load, choice.seed, layout.types)
      : parcelsOn(node.inside, node.load, choice.seed, layout.types, node.id);
    return { ...node, children: parcels.map((parcel) => parcelNode(layout, parcel, boundsOf(parcel, layout.types))) };
  }
  return { ...node, children: node.children.map((child) => withLoads(layout, child, choice)) };
}

function parcelNode({ types }: Layout, parcel: Parcel, box: Box): StoreNode {
  const { id, sort, kind, fill } = parcel;
  const { type, holds } = sortOf(sort);
  const own = type === undefined ? undefined : types[type]!;
  return {
    ...{ id, name: PARCEL_KINDS[kind]!, kind: 'object', box, parcel, children: [] },
    ...(type && own && { type, name: own.name, handling: own.handling! }),
    ...(holds && { holds }),
    ...(fill && { fill }),
  };
}

/** Something that is taken out to look at: standing straight, and with its lid off if what is inside can be shown. */
export function unpacked({ types }: Layout, node: StoreNode): StoreNode {
  const { type, parcel, box, holds } = node;
  const lidless = type === undefined ? undefined : types[type]!.opens;
  const shows = lidless !== undefined && (!holds || fitsInRows(productById(holds.product), holds.count, types[lidless]!.inside!));
  const open = shows ? lidless : type;
  if (!parcel && open === type) return node;
  const { size, inside, handling, name } = open === undefined ? {} as Partial<Layout['types'][string]> : types[open]!;
  const corner = { x: box.x, y: box.y, up: box.up };
  const straight: Box = size
    ? { ...corner, ...size }
    : { ...corner, ...(({ width, depth, height }) => ({ width, depth, height }))(boundsOf({ ...parcel!, rotation: UPRIGHT }, types)) };
  const { turn: _, ...rest } = node;
  return {
    ...rest,
    box: straight,
    ...(open && { type: open, name: name!, handling: handling! }),
    ...(inside && { inside: { ...inside, x: corner.x + inside.x, y: corner.y + inside.y, up: corner.up + inside.up } }),
    ...(parcel && {
      parcel: { ...parcel, place: baseOf(parcel, straight, types), rotation: UPRIGHT, on: [], under: [], exposed: true, alone: true },
    }),
  };
}

/** Where the origin of a parcel is when it stands straight in a box. For sacks that isn't quite the middle. */
function baseOf(parcel: Parcel, box: Box, types: Layout['types']): Parcel['place'] {
  const bounds = boundsOf({ ...parcel, place: { x: 0, y: 0, up: 0 }, rotation: UPRIGHT }, types);
  const [middle, own] = [centreOf(box), centreOf(bounds)];
  return { x: middle.x - own.x, y: middle.y - own.y, up: box.up - bounds.up };
}
