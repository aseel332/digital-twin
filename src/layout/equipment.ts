import { centreOf } from './geometry.ts';
import { palletLocations, type Pallet } from './pallets.ts';
import { RACK_PARTS, shelfLocations, type RackBay, type ShelfLocation } from './racks.ts';
import { allNodes, type StoreNode } from './tree.ts';
import type { Batch, Box, Handling, Layout, ObjectType, Position, RackDesign, Size } from './types.ts';

/** Something that people and robots can move, other than the products themselves. */
export interface Equipment extends Position {
  id: string;
  /** Key into the layout's types. */
  type: string;
  name: string;
  size: Size;
  /** How far it is turned, in radians. At zero its front faces higher y. `x`, `y` and `up` are the middle of its base. */
  turn: number;
  handling: Handling;
  /** The products in a carton. */
  holds?: Batch;
  /** The hollow part, for open containers. A position in the store. */
  inside?: Box;
  /** The shelf location or rack bay it belongs to. */
  place?: string;
}

/** Everything that has places for products. */
interface Shelving {
  racks: RackBay[];
  pallets: Pallet[];
}

/** How far a sheet of paper stands off the shelf it is taped to. */
const PAPER_LIFT = 0.001;
/** The part of a sign that is taped to the shelf. */
const TAPED = 0.02;
/** Between the front of a tray or carton and the front of the shelf. */
const FRONT_GAP = 0.004;

/** The crates, cartons and stools in a part of the store. */
export function looseEquipment(node: StoreNode, layout: Layout): Equipment[] {
  return allNodes(node).flatMap(({ id, type, name, box, turn = 0, handling, holds, inside }) =>
    type && handling
      ? [{
          ...{ id, type, name, handling, turn, size: layout.types[type]!.size },
          ...{ ...centreOf(box), up: box.up },
          ...(holds && { holds }),
          ...(inside && { inside }),
        }]
      : [],
  );
}

/** Everything that belongs to the racks: trays, waiting cartons and paper signs. */
export function rackEquipment(bays: RackBay[], layout: Layout): Equipment[] {
  const { racks, types } = layout;
  const place = (id: string, type: string, box: Box, bay: RackBay, more: Partial<Equipment>): Equipment => ({
    ...{ id, type, name: types[type]!.name, handling: types[type]!.handling!, size: types[type]!.size },
    ...{ ...centreOf(box), up: box.up, turn: bay.facing === 'high' ? 0 : Math.PI },
    ...more,
  });
  return bays.flatMap((bay) => [
    ...shelfLocations(bay, racks).flatMap((location) => {
      const { code } = location;
      const holds = racks.backstock[code];
      if (holds) {
        return [place(`${code}/carton`, 'small-carton', atFront(location, types['small-carton']!), bay, { place: code, holds })];
      }
      if (!racks.trays.includes(bay.id)) return [];
      return [place(`${code}/tray`, 'cardboard-tray', atFront(location, types['cardboard-tray']!), bay, { place: code })];
    }),
    ...(racks.signs.includes(bay.id.split('-')[0]!)
      ? [place(`${bay.id}/sign`, 'paper-sign', signOn(bay, layout), bay, { place: bay.id })]
      : []),
  ]);
}

/** Every location with a label, on shelves and on pallets. */
export function allLocations({ racks, pallets }: Shelving, design: RackDesign): ShelfLocation[] {
  return [
    ...racks.flatMap((bay) => shelfLocations(bay, design)),
    ...pallets.flatMap((pallet) => palletLocations(pallet, design)),
  ];
}

/** The locations to fill with products, with the space that is left for them. */
export function stockLocations(shelving: Shelving, { racks, types }: Layout): ShelfLocation[] {
  const { inside } = types['cardboard-tray']!;
  return allLocations(shelving, racks)
    .filter(({ code }) => !racks.backstock[code])
    .map((location) => {
      if (!racks.trays.includes(location.bay)) return location;
      const { x, y, up } = atFront(location, types['cardboard-tray']!);
      const space = {
        ...{ x: x + inside!.x, y: y + inside!.y, up: up + inside!.up },
        ...{ width: inside!.width, depth: inside!.depth, height: location.space.height - inside!.up },
      };
      return { ...location, space };
    });
}

/** The space of something that stands in the middle of a location, near the edge of the shelf. */
function atFront({ space, facing }: ShelfLocation, { size }: ObjectType): Box {
  return {
    ...size,
    x: space.x + (space.width - size.width) / 2,
    y: facing === 'high' ? space.y + space.depth - FRONT_GAP - size.depth : space.y + FRONT_GAP,
    up: space.up,
  };
}

/** Signs hang from the top shelf, between two labels so that both can be scanned. */
function signOn(bay: RackBay, { racks, types }: Layout): Box {
  const { size } = types['paper-sign']!;
  const labels = shelfLocations(bay, racks).slice(-2).map(({ label }) => label.x);
  const front = bay.facing === 'high' ? bay.box.y + bay.box.depth + PAPER_LIFT : bay.box.y - PAPER_LIFT - size.depth;
  return {
    ...size,
    x: (labels[0]! + labels[1]! - size.width) / 2,
    y: front,
    up: bay.box.up + racks.shelfHeights.at(-1)! - RACK_PARTS.shelfEdge + TAPED - size.height,
  };
}
