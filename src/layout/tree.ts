import { isSideways, turnTowards } from './front.ts';
import { centreOf } from './geometry.ts';
import type { Parcel } from '../parcels/types.ts';
import type { Batch, Box, Facing, Handling, Layout, PigeonholeDesign, PlacedObject, Position, RackRow, RackType, Sign, Zone } from './types.ts';

/**
 * One thing in the store: the store itself, a zone, or an object. Nodes nest,
 * so a packet belongs to a crate, the crate to a truck, and the truck to a zone.
 */
export interface StoreNode {
  id: string;
  name: string;
  /** A floor is an empty place to put things, for tasks that need nothing else. */
  kind: 'store' | 'zone' | 'object' | 'floor';
  /** Key into the layout's types. Only objects have one. */
  type?: string;
  /** Position in the store, not relative to the parent. Turned things take up more than their own size. */
  box: Box;
  /** The hollow part, for containers. Also a position in the store. */
  inside?: Box;
  colour?: string;
  /** The side its front is on, for things that have one. */
  facing?: Facing;
  /** How far it is turned around its middle, in radians. */
  turn?: number;
  /** Only for rack bays. */
  rack?: RackType;
  /** Only for racks of pigeonholes. */
  pigeonholes?: PigeonholeDesign;
  /** Only for things that people and robots can move. */
  handling?: Handling;
  /** The products in a carton. */
  holds?: Batch;
  /** What a crate is packed with, by its name in data/loads.json. */
  fill?: string;
  /** The number of the order that a bag holds, or that a screen shows. */
  order?: string;
  /** The code of the pigeonhole that a bag stands in. */
  pigeonhole?: string;
  /** How a truck or trolley is loaded. Its parcels are added by `withLoads`. */
  load?: string;
  /** Only for parcels in a truck or on a trolley, which can lie at any angle. */
  parcel?: Parcel;
  /** The places on top of a pallet. */
  bins?: string[];
  /** What is written on a sign or bin. */
  sign?: Sign;
  children: StoreNode[];
}

export function buildTree(layout: Layout): StoreNode {
  return {
    id: 'store',
    name: layout.name,
    kind: 'store',
    box: { x: 0, y: 0, up: 0, ...layout.size },
    children: layout.zones.map((zone) => buildZone(layout, zone)),
  };
}

export function findNode(node: StoreNode, id: string): StoreNode | undefined {
  if (node.id === id) return node;
  for (const child of node.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return undefined;
}

export function allNodes(node: StoreNode): StoreNode[] {
  return [node, ...node.children.flatMap(allNodes)];
}

/** Copies a node and everything in it to a new position. */
export function moveNode(node: StoreNode, dx: number, dy: number, dup: number): StoreNode {
  const shift = <T extends Position>(place: T): T => ({ ...place, x: place.x + dx, y: place.y + dy, up: place.up + dup });
  return {
    ...node,
    box: shift(node.box),
    ...(node.inside && { inside: shift(node.inside) }),
    ...(node.parcel && { parcel: { ...node.parcel, place: shift(node.parcel.place) } }),
    children: node.children.map((child) => moveNode(child, dx, dy, dup)),
  };
}

function buildZone(layout: Layout, zone: Zone): StoreNode {
  const corner = { x: zone.x, y: zone.y, up: 0 };
  return {
    id: zone.id,
    name: zone.name,
    kind: 'zone',
    box: { ...corner, width: zone.width, depth: zone.depth, height: zone.height },
    colour: zone.colour,
    children: [...(zone.objects ?? []), ...rackBays(layout, zone.rackRows ?? [])].map((object) =>
      buildObject(layout, object, corner),
    ),
  };
}

/** `corner` is where the object's position is measured from. */
export function buildObject(layout: Layout, object: PlacedObject, corner: Position): StoreNode {
  const type = layout.types[object.type];
  if (!type) throw new Error(`"${object.id}" has unknown type "${object.type}"`);

  const at = { x: corner.x + object.x, y: corner.y + object.y, up: corner.up + (object.up ?? 0) };
  // Turned containers count as solid, because everything in a container is measured straight.
  const inside = type.inside && !object.turn && (object.facing ?? 'high') === 'high' && {
    ...type.inside,
    x: at.x + type.inside.x,
    y: at.y + type.inside.y,
    up: at.up + type.inside.up,
  };
  if (object.contents && !inside) throw new Error(`"${object.id}" has contents but is not hollow, or is turned`);
  if (object.holds && type.inside && !inside) throw new Error(`"${object.id}" is open and turned, so the products in it can't be shown`);
  const turn = ((object.turn ?? 0) * Math.PI) / 180;
  /** Racks are drawn by the side they face. Things that can be moved are drawn by how far they are turned. */
  const facingTurn = type.handling ? turn + turnTowards(object.facing) : turn;
  const { width, depth, height } = type.size;
  const size = isSideways(object.facing) ? { width: depth, depth: width, height } : type.size;

  return {
    id: object.id,
    name: type.name,
    kind: 'object',
    type: object.type,
    box: turned({ ...at, ...size }, turn),
    ...(inside && { inside }),
    colour: type.colour,
    ...(object.facing && { facing: object.facing }),
    ...(facingTurn !== 0 && { turn: facingTurn }),
    ...(type.rack && { rack: type.rack }),
    ...(type.pigeonholes && { pigeonholes: type.pigeonholes }),
    ...(type.handling && { handling: type.handling }),
    ...(object.holds && { holds: object.holds }),
    ...(object.fill && { fill: object.fill }),
    ...(object.order && { order: object.order }),
    ...(object.load && { load: object.load }),
    ...(object.bins && { bins: object.bins }),
    ...(object.sign && { sign: object.sign }),
    children: inside ? (object.contents ?? []).map((item) => buildObject(layout, item, inside)) : [],
  };
}

/** The space that a box takes up when it is turned around its middle. */
function turned(box: Box, turn: number): Box {
  if (turn === 0) return box;
  const [cos, sin] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
  const [width, depth] = [box.width * cos + box.depth * sin, box.width * sin + box.depth * cos];
  const { x, y } = centreOf(box);
  return { ...box, x: x - width / 2, y: y - depth / 2, width, depth };
}

/**
 * Turns rack rows into single bays, named by aisle and number, such as A1-002.
 * Numbers run along each side of the aisle in turn, from the receiving end.
 */
function rackBays(layout: Layout, rows: RackRow[]): PlacedObject[] {
  const lastNumber = new Map<string, number>();
  return rows.flatMap((row) =>
    row.aisles.flatMap((aisle, side) =>
      Array.from({ length: row.bays }, (_, index): PlacedObject => {
        const number = (lastNumber.get(aisle) ?? 0) + 1;
        lastNumber.set(aisle, number);
        const type = index >= row.bays - row.fastBays ? 'rack-bay-fast' : 'rack-bay';
        const size = layout.types[type]?.size;
        if (!size) throw new Error(`Missing type "${type}"`);
        return {
          id: `${aisle}-${String(number).padStart(3, '0')}`,
          type,
          x: index * size.width,
          y: row.y + side * size.depth,
          facing: side === 0 ? 'low' : 'high',
        };
      }),
    ),
  );
}
