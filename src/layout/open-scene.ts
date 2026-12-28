import { withBags } from '../orders/bags.ts';
import { PARCEL_KINDS } from '../parcels/parcels.ts';
import { unpacked, withLoads, type LoadChoice } from '../parcels/truck.ts';
import type { Parcel } from '../parcels/types.ts';
import { nodeBlocks, wallBlocks, type Block } from './blocks.ts';
import { doorLeaves } from './building.ts';
import { looseEquipment, rackEquipment, type Equipment } from './equipment.ts';
import { frontOf } from './front.ts';
import { centreOf, cropRect, expandRect, rectContains, rectsOverlap } from './geometry.ts';
import { palletsIn, type Pallet } from './pallets.ts';
import { pigeonholeRacks, type PigeonholeRack } from './pigeonholes.ts';
import { rackBays, type RackBay } from './racks.ts';
import { TASKS, type Task } from './tasks.ts';
import { cabOf, isTruck, type Truck } from './truck.ts';
import { neighbour } from './street.ts';
import { allNodes, buildObject, buildTree, findNode, moveNode, type StoreNode } from './tree.ts';
import type { Layout, Rect } from './types.ts';

/** Everything needed to draw and walk around the store, or one part of it. */
export interface OpenScene {
  id: string;
  name: string;
  /** Where the walker may go. */
  area: Rect;
  floor: Rect;
  zones: StoreNode[];
  /** Whether to draw the building. Single objects stand on a plain floor instead. */
  building: boolean;
  /** The things in the store, drawn as plain blocks until they get real models. */
  objects: Block[];
  trucks: Truck[];
  racks: RackBay[];
  /** Racks for packed orders. The bags in them are part of the equipment. */
  pigeonholes: PigeonholeRack[];
  /** Pallets with goods on top. The pallets themselves are part of the equipment. */
  pallets: Pallet[];
  /** Crates, cartons and other things that can be moved. */
  equipment: Equipment[];
  /** Sacks and packs of bottles in a truck or on a trolley, which have no crate or carton around them. */
  sacks: Parcel[];
  /** The job to do here, if this is a scene for practising one. */
  task?: Task;
  /** Everything solid: the objects, walls and open doors. */
  blocks: Block[];
  /** Places to start from, best first. Some may turn out to be blocked. */
  views: View[];
  /** How much the walker sees from top to bottom, in degrees, if not as usual. */
  angle?: number;
}

/** Where to stand, and the point to look at. */
export interface View {
  from: { x: number; y: number };
  to: { x: number; y: number; up: number };
}

/** Space to walk around a zone or object that is opened by itself. */
const MARGIN = 1.5;
/** A loaded truck or a long rack is too large to see from there. */
const TRUCK_MARGIN = 2.4;
const LONG_RACK_MARGIN = 3;
/** How far inside a zone to stand, enough to be clear of its wall. */
const WALL_GAP = 0.35;
/** One more step into a room, away from the door. */
const BESIDE_DOOR = 0.15;
/** Looking at this height keeps both the floor and the tops of racks in view. */
const LOOK_HEIGHT = 1.4;
/** Room for a few crates next to each other. */
const PRACTICE_FLOOR = { width: 1.1, depth: 0.6, height: 0.4 } as const;
/** How far from a single object to stand when it opens. Low things are looked down at, from closer by. */
const VIEWING_DISTANCE = { low: 0.4, usual: 1, truck: 1.6, longRack: 2.4 } as const;
const LOW = 0.6;
/** Low things are far from the eye, so the picture is zoomed in. */
const CLOSE_UP = 42;

const FIRST_LOAD: LoadChoice = { seed: 1 };

/** Opens the whole store, a zone, any single object or parcel, or a task by its ID. */
export function openScene(layout: Layout, id = 'store', load = FIRST_LOAD): OpenScene | undefined {
  const task = TASKS.find((each) => each.id === id);
  const store = stockedTree(layout, task?.load ?? load);
  if (task) return openTask(layout, store, task);
  const node = findNode(store, id);
  if (!node) return undefined;
  if (node.kind === 'store') return openStore(layout, store);
  return node.kind === 'zone' ? openZone(layout, node) : openObject(layout, node);
}

/** The whole store, with parcels in the truck and bags in the pigeonholes. */
function stockedTree(layout: Layout, load: LoadChoice): StoreNode {
  return withBags(layout, withLoads(layout, buildTree(layout), load));
}

/** The same place without anything in it, so nothing invisible gets in the way. There is no job to do there either. */
export function emptied({ task: _, ...scene }: OpenScene): OpenScene {
  const removed = new Set([...scene.objects, ...scene.trucks, ...scene.racks, ...scene.pigeonholes, ...scene.equipment, ...scene.sacks].map(({ id }) => id));
  return { ...scene, objects: [], trucks: [], racks: [], pigeonholes: [], pallets: [], equipment: [], sacks: [], blocks: scene.blocks.filter((block) => !removed.has(block.id)) };
}

/** The parts worth offering in a menu: the store, its zones, full containers, one parcel of each kind, and tasks. */
export function sceneChoices(layout: Layout, load = FIRST_LOAD): { id: string; name: string }[] {
  const nodes = allNodes(stockedTree(layout, load));
  const places = nodes.filter((node) => node.kind !== 'object' || node.children.length > 0);
  const inTrucks = nodes.filter(isTruck).flatMap(({ children }) => children);
  const parcels = Object.entries(PARCEL_KINDS).flatMap(([kind, name]) => {
    const first = inTrucks.find(({ parcel }) => parcel?.kind === kind);
    return first ? [{ id: first.id, name }] : [];
  });
  return [...places, ...parcels, ...TASKS].map(({ id, name }) => ({ id, name }));
}

function openStore(layout: Layout, store: StoreNode): OpenScene {
  const { solid, ...drawn } = contents(layout, store);
  return {
    id: store.id,
    name: store.name,
    area: layout.site,
    floor: store.box,
    zones: store.children,
    building: true,
    ...drawn,
    blocks: [...solidBuilding(layout), ...solid],
    // Straight ahead to the far wall, so the view is almost level.
    views: [
      { from: layout.spawn, to: { x: layout.size.width, y: layout.spawn.y, up: LOOK_HEIGHT } },
    ],
  };
}

/** Keeps the zone's place in the building, without the objects around it. */
function openZone(layout: Layout, zone: StoreNode): OpenScene {
  const { solid, ...drawn } = contents(layout, zone);
  const margin = drawn.trucks.length > 0 ? TRUCK_MARGIN : MARGIN;
  const area = expandRect(zone.box, margin);
  return {
    id: zone.id,
    name: zone.name,
    area,
    floor: area,
    zones: [zone],
    building: true,
    ...drawn,
    blocks: [
      ...solidBuilding(layout)
        .filter((block) => rectsOverlap(block, area))
        .map((block) => ({ ...block, ...cropRect(block, area) })),
      ...solid,
    ],
    // Rooms with things in them are seen from the door, as when someone walks in.
    views: [...(zone.children.length > 0 ? doorViews(layout, zone.box) : []), ...zoneViews(zone.box, margin)],
  };
}

/** From just inside each door of a room to its middle. */
function doorViews({ walls }: Layout, zone: Rect): View[] {
  const centre = centreOf(zone);
  return walls.flatMap(({ x, y, width, depth, openings = [] }) =>
    openings.flatMap(({ kind, from, to }): View[] => {
      const middle = (from + to) / 2;
      const door = width >= depth ? { x: middle, y: y + depth / 2 } : { x: x + width / 2, y: middle };
      if (kind !== 'cold-door' || !rectContains(expandRect(zone, WALL_GAP), door.x, door.y)) return [];
      const share = (WALL_GAP + BESIDE_DOOR) / Math.hypot(centre.x - door.x, centre.y - door.y);
      const inside = { x: door.x + (centre.x - door.x) * share, y: door.y + (centre.y - door.y) * share };
      return [{ from: inside, to: { ...centre, up: LOOK_HEIGHT } }];
    }),
  );
}

/**
 * Looks along the zone from either end. Zones that are full of objects need to
 * be seen from outside instead: from each side, then from each corner.
 */
function zoneViews(zone: Rect, margin: number): View[] {
  const centre = centreOf(zone);
  const inside = expandRect(zone, -WALL_GAP);
  const outside = expandRect(zone, margin - WALL_GAP);
  const lowX = (rect: Rect) => ({ x: rect.x, y: centre.y });
  const highX = (rect: Rect) => ({ x: rect.x + rect.width, y: centre.y });
  const lowY = (rect: Rect) => ({ x: centre.x, y: rect.y });
  const highY = (rect: Rect) => ({ x: centre.x, y: rect.y + rect.depth });

  const ends = zone.width >= zone.depth ? [lowX, highX] : [lowY, highY];
  const corners = [lowX, highX].flatMap((side) =>
    [lowY, highY].map((end) => ({ x: side(outside).x, y: end(outside).y })),
  );
  return [
    ...ends.map((end) => end(inside)),
    ...[highX, lowX, highY, lowY].map((side) => side(outside)),
    ...corners,
  ].map((from) => ({ from, to: { ...centre, up: LOOK_HEIGHT } }));
}

/** Opens the task's room, or puts its rack bay or truck on the floor, with the things to use in it. */
function openTask(layout: Layout, store: StoreNode, task: Task): OpenScene {
  const place = task.place === undefined ? emptyFloor(task) : findNode(store, task.place);
  if (!place) throw new Error(`Task "${task.id}" has no place "${task.place}"`);
  const tools = task.objects.map((object) => buildObject(layout, object, place.box));
  const { id, name } = task;
  const open = place.kind === 'zone' ? openZone : openObject;
  return { ...open(layout, { ...place, children: [...place.children, ...tools] }), id, name, task };
}

/** Somewhere to put the things for a task that needs nothing else. */
function emptyFloor({ id, name }: Task): StoreNode {
  return { id, name, kind: 'floor', facing: 'high', box: { x: 0, y: 0, up: 0, ...PRACTICE_FLOOR }, children: [] };
}

/** Puts the object on the floor by itself, viewed from its front or right-hand side. */
function openObject(layout: Layout, node: StoreNode): OpenScene {
  const alone = unpacked(layout, node);
  const moved = moveNode(alone, -alone.box.x, -alone.box.y, -alone.box.up);
  const { box } = moved;
  const centre = centreOf(box);
  const { solid, ...drawn } = contents(layout, moved);
  const area = expandRect(box, drawn.trucks.length > 0 ? TRUCK_MARGIN : drawn.pigeonholes.length > 0 ? LONG_RACK_MARGIN : MARGIN);
  return {
    id: node.id,
    name: alone.name,
    area,
    floor: area,
    zones: [],
    building: false,
    ...drawn,
    blocks: solid,
    ...(box.height < LOW && { angle: CLOSE_UP }),
    views: [
      {
        from: { ...centre, ...inFrontOf(moved) },
        to: { ...centre, up: box.height / 2 },
      },
    ],
  };
}

function inFrontOf(node: StoreNode): { x: number; y?: number } {
  const { box, facing } = node;
  if (!isTruck(node)) {
    const front = frontOf(box, facing ?? 'high');
    const { low, usual, longRack } = VIEWING_DISTANCE;
    return front.at(front.width / 2, -(box.height < LOW ? low : node.pigeonholes ? longRack : usual));
  }
  return { x: box.x + box.width + VIEWING_DISTANCE.truck };
}

/** Sorts what is inside a node by how it is drawn. `solid` is what stops the walker. */
function contents(layout: Layout, node: StoreNode): Pick<OpenScene, 'objects' | 'trucks' | 'racks' | 'pigeonholes' | 'pallets' | 'equipment' | 'sacks'> & { solid: Block[] } {
  const nodes = allNodes(node);
  const racks = rackBays(nodes);
  const pigeonholes = pigeonholeRacks(nodes);
  const trucks = nodes.filter(isTruck).map(({ id, box, inside }) => ({ id, box, inside: inside! }));
  const loose = looseEquipment(node, layout);
  const sacks = nodes.flatMap(({ parcel, type }) => (parcel && !type ? [parcel] : []));
  const modelled = new Set([...trucks, ...racks, ...pigeonholes, ...loose, ...sacks].map(({ id }) => id));
  const blocks = nodeBlocks(node);
  return {
    objects: blocks.filter(({ id }) => !modelled.has(id)),
    trucks,
    racks,
    pigeonholes,
    pallets: palletsIn(nodes),
    equipment: [...loose, ...rackEquipment(racks, layout)],
    sacks,
    solid: [...blocks, ...trucks.map((truck) => ({ ...cabOf(truck), id: truck.id, colour: '' }))],
  };
}

function solidBuilding(layout: Layout): Block[] {
  return [
    ...layout.walls.flatMap((wall) => wallBlocks(wall, layout.size.height)),
    ...doorLeaves(layout),
    { ...neighbour(layout), id: 'neighbour', colour: '' },
  ];
}

/** The name of the place at a point, for the on-screen readout. */
export function placeAt(scene: OpenScene, x: number, y: number): string {
  const zone = scene.zones.find((candidate) => rectContains(candidate.box, x, y));
  if (zone) return zone.name;
  if (scene.id !== 'store') return scene.name;
  return rectContains(scene.floor, x, y) ? 'Corridor' : 'Outside';
}
