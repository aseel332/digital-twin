import type { Box, Layout, PlacedObject, RackRow, Side, Zone } from './types.ts';

/**
 * One thing in the store: the store itself, a zone, or an object. Nodes nest,
 * so a packet belongs to a crate, the crate to a truck, and the truck to a zone.
 */
export interface StoreNode {
  id: string;
  name: string;
  kind: 'store' | 'zone' | 'object';
  /** Key into the layout's types. Only objects have one. */
  type?: string;
  /** Position in the store, not relative to the parent. */
  box: Box;
  /** The hollow part, for containers. Also a position in the store. */
  inside?: Box;
  colour?: string;
  /** The side its front is on, for things that have one. */
  facing?: Side;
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
  const shift = (box: Box): Box => ({ ...box, x: box.x + dx, y: box.y + dy, up: box.up + dup });
  return {
    ...node,
    box: shift(node.box),
    ...(node.inside && { inside: shift(node.inside) }),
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

function buildObject(
  layout: Layout,
  object: PlacedObject,
  corner: { x: number; y: number; up: number },
): StoreNode {
  const type = layout.types[object.type];
  if (!type) throw new Error(`"${object.id}" has unknown type "${object.type}"`);

  const at = { x: corner.x + object.x, y: corner.y + object.y, up: corner.up + (object.up ?? 0) };
  const inside = type.inside && {
    ...type.inside,
    x: at.x + type.inside.x,
    y: at.y + type.inside.y,
    up: at.up + type.inside.up,
  };
  if (object.contents && !inside) throw new Error(`"${object.id}" has contents but is not hollow`);

  return {
    id: object.id,
    name: type.name,
    kind: 'object',
    type: object.type,
    box: { ...at, ...type.size },
    ...(inside && { inside }),
    colour: type.colour,
    ...(object.facing && { facing: object.facing }),
    children: inside ? (object.contents ?? []).map((item) => buildObject(layout, item, inside)) : [],
  };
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
