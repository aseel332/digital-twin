import type { Parcel } from '../parcels/types.ts';
import { frontOf } from './front.ts';
import { centreOf } from './geometry.ts';
import { palletLocations, type Pallet } from './pallets.ts';
import { seededRandom } from '../random.ts';
import { LABEL_SIZE, RACK_PARTS, shelfLocations, type RackBay, type ShelfLocation } from './racks.ts';
import { crooked } from './rotation.ts';
import { allNodes, type StoreNode } from './tree.ts';
import type { Batch, Box, Handling, Layout, ObjectType, Position, RackDesign, Rotation, Sign, Size } from './types.ts';

/** Something that people and robots can move, other than the products themselves. */
export interface Equipment extends Position {
  id: string;
  /** Key into the layout's types. */
  type: string;
  name: string;
  size: Size;
  /** How far it is turned, in radians. At zero its front faces higher y. `x`, `y` and `up` are the middle of its base. */
  turn: number;
  /** Takes the place of `turn` for things that don't hang or stand straight. */
  rotation?: Rotation;
  handling: Handling;
  /** The products in a carton. */
  holds?: Batch;
  /** What a crate is packed with, by its name in data/loads.json. */
  fill?: string;
  /** The number of the order that a bag holds, or that a screen shows. */
  order?: string;
  /** The code of the pigeonhole that a bag stands in. */
  pigeonhole?: string;
  /** Only for parcels in a truck or on a trolley. */
  parcel?: Parcel;
  /** What is written on a sign or bin. */
  sign?: Sign;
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
/** Between a label and the name next to it. */
const NAME_GAP = 0.012;
/** The most that names hang crooked, in radians. */
const NAME_TIP = 0.05;
/** Between the front of a tray or carton and the front of the shelf. */
const FRONT_GAP = 0.004;
/** How far trays and bins stand from the middle, as a share of the free space beside them. */
const OFF_CENTRE = 0.7;

/** The crates, cartons, trolleys and other things that can be moved in a part of the store. */
export function looseEquipment(node: StoreNode, layout: Layout): Equipment[] {
  return allNodes(node).flatMap(({ id, type, name, box, turn = 0, handling, holds, fill, order, pigeonhole, parcel, inside, sign }) =>
    type && handling
      ? [{
          ...{ id, type, name, handling, turn, size: layout.types[type]!.size },
          ...{ ...centreOf(box), up: box.up },
          ...(parcel && { ...parcel.place, rotation: parcel.rotation, parcel }),
          ...(holds && { holds }),
          ...(fill && { fill }),
          ...(order && { order }),
          ...(pigeonhole && { pigeonhole }),
          ...(inside && { inside }),
          ...(sign && { sign }),
        }]
      : [],
  );
}

/** Everything that belongs to the racks: trays, waiting cartons, paper signs and names. */
export function rackEquipment(bays: RackBay[], layout: Layout): Equipment[] {
  const { racks, types } = layout;
  const place = (id: string, type: string, box: Box, bay: RackBay, more: Partial<Equipment>): Equipment => ({
    ...{ id, type, name: types[type]!.name, handling: types[type]!.handling!, size: types[type]!.size },
    ...{ ...centreOf(box), up: box.up, turn: frontOf(bay.box, bay.facing).turn },
    ...more,
  });
  const named = (bay: RackBay, list: string[]): boolean => list.includes(bay.id.split('-')[0]!);
  return bays.flatMap((bay) => [
    ...shelfLocations(bay, racks).flatMap((location) => {
      const { code } = location;
      const holds = racks.backstock[code];
      if (holds) {
        return [place(`${code}/carton`, 'small-carton', atFront(location, types['small-carton']!), bay, { place: code, holds })];
      }
      const tray = trayAt(location, racks);
      return tray ? [place(`${code}/tray`, tray, trayBox(location, types[tray]!), bay, { place: code })] : [];
    }),
    ...(named(bay, racks.names)
      ? shelfLocations(bay, racks).map((location) => {
          const { code, facing } = location;
          const tip = (seededRandom(`${code} name`)() - 0.5) * 2 * NAME_TIP;
          const rotation = crooked(tip, frontOf(bay.box, facing).turn);
          return place(`${code}/name`, 'name-strip', nameBeside(location, types['name-strip']!), bay, { place: code, rotation });
        })
      : []),
    ...(named(bay, racks.signs)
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
  return allLocations(shelving, racks)
    .filter(({ code }) => !racks.backstock[code])
    .map((location) => {
      const tray = trayAt(location, racks);
      if (!tray) return location;
      const { size, inside } = types[tray]!;
      const front = frontOf(trayBox(location, types[tray]!), location.facing);
      const space = {
        ...front.area(inside!.x, size.depth - inside!.y - inside!.depth, inside!.width, inside!.depth),
        ...{ up: location.space.up + inside!.up, height: location.space.height - inside!.up },
      };
      return { ...location, space };
    });
}

/** The type of tray or bin that products lie in at a location, if any. */
export function trayAt({ code, bay }: Pick<ShelfLocation, 'code' | 'bay'>, { trays }: RackDesign): string | undefined {
  return Object.keys(trays).find((type) => trays[type]!.includes(bay) || trays[type]!.includes(code));
}

/** Nobody puts a tray or bin back in exactly the same place. */
function trayBox(location: ShelfLocation, type: ObjectType): Box {
  return atFront(location, type, (seededRandom(`${location.code} tray`)() * 2 - 1) * OFF_CENTRE);
}

/**
 * The space of something that stands near the edge of a shelf. `side` is 0 in
 * the middle of its location, -1 as far left as it can be, and 1 as far right.
 */
function atFront({ space, facing }: ShelfLocation, { size }: ObjectType, side = 0): Box {
  const front = frontOf(space, facing);
  return {
    ...front.area(((front.width - size.width) / 2) * (1 + side), FRONT_GAP, size.width, size.depth),
    ...{ up: space.up, height: size.height },
  };
}

/** Names are taped to the edge of the shelf, to the right of the label, and hang down past it. */
function nameBeside({ label, facing }: ShelfLocation, { size }: ObjectType): Box {
  const front = frontOf({ ...label, width: 0, depth: 0 }, facing);
  return {
    ...front.area(LABEL_SIZE.width / 2 + NAME_GAP, -PAPER_LIFT - size.depth, size.width, size.depth),
    ...{ up: label.up + RACK_PARTS.shelfEdge / 2 - size.height, height: size.height },
  };
}

/** Signs hang from the top shelf, between two labels so that both can be scanned. */
function signOn(bay: RackBay, { racks, types }: Layout): Box {
  const { size } = types['paper-sign']!;
  const [second, last] = shelfLocations(bay, racks).slice(-2).map(({ label }) => label);
  const front = frontOf(bay.box, bay.facing);
  const corner = front.at(0, 0);
  const middle = (Math.hypot(second!.x - corner.x, second!.y - corner.y) + Math.hypot(last!.x - corner.x, last!.y - corner.y)) / 2;
  return {
    ...front.area(middle - size.width / 2, -PAPER_LIFT - size.depth, size.width, size.depth),
    ...{ up: bay.box.up + bay.rack.shelfHeights.at(-1)! - RACK_PARTS.shelfEdge + TAPED - size.height, height: size.height },
  };
}
