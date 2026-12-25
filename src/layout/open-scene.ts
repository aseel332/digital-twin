import { nodeBlocks, wallBlocks, type Block } from './blocks.ts';
import { doorLeaves } from './building.ts';
import { centreOf, cropRect, expandRect, rectContains, rectsOverlap } from './geometry.ts';
import { rackBays, type RackBay } from './racks.ts';
import { allNodes, buildTree, findNode, moveNode, type StoreNode } from './tree.ts';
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
  racks: RackBay[];
  /** Everything solid: the objects, walls and open doors. */
  blocks: Block[];
  /** Places to start from, best first. Some may turn out to be blocked. */
  views: View[];
}

/** Where to stand, and the point to look at. */
export interface View {
  from: { x: number; y: number };
  to: { x: number; y: number; up: number };
}

/** Space to walk around a zone or object that is opened by itself. */
const MARGIN = 1.5;
/** How far inside a zone to stand, enough to be clear of its wall. */
const WALL_GAP = 0.35;
/** Looking at this height keeps both the floor and the tops of racks in view. */
const LOOK_HEIGHT = 1.4;
/** How far from a single object to stand when it opens. */
const VIEWING_DISTANCE = 1;

/** Opens the whole store, a zone, or any single object by its ID. */
export function openScene(layout: Layout, id = 'store'): OpenScene | undefined {
  const store = buildTree(layout);
  const node = findNode(store, id);
  if (!node) return undefined;
  if (node.kind === 'store') return openStore(layout, store);
  return node.kind === 'zone' ? openZone(layout, node) : openObject(node);
}

/** The same place without anything in it, so nothing invisible gets in the way. */
export function emptied(scene: OpenScene): OpenScene {
  const removed = new Set([...scene.objects, ...scene.racks].map(({ id }) => id));
  return { ...scene, objects: [], racks: [], blocks: scene.blocks.filter((block) => !removed.has(block.id)) };
}

/** The parts worth offering in a menu: the store, its zones, and full containers. */
export function sceneChoices(layout: Layout): { id: string; name: string }[] {
  return allNodes(buildTree(layout))
    .filter((node) => node.kind !== 'object' || node.children.length > 0)
    .map(({ id, name }) => ({ id, name }));
}

function openStore(layout: Layout, store: StoreNode): OpenScene {
  const { objects, racks, solid } = contents(store);
  return {
    id: store.id,
    name: store.name,
    area: layout.site,
    floor: store.box,
    zones: store.children,
    building: true,
    objects,
    racks,
    blocks: [...solidBuilding(layout), ...solid],
    // Straight ahead to the far wall, so the view is almost level.
    views: [
      { from: layout.spawn, to: { x: layout.size.width, y: layout.spawn.y, up: LOOK_HEIGHT } },
    ],
  };
}

/** Keeps the zone's place in the building, without the objects around it. */
function openZone(layout: Layout, zone: StoreNode): OpenScene {
  const area = expandRect(zone.box, MARGIN);
  const { objects, racks, solid } = contents(zone);
  return {
    id: zone.id,
    name: zone.name,
    area,
    floor: area,
    zones: [zone],
    building: true,
    objects,
    racks,
    blocks: [
      ...solidBuilding(layout)
        .filter((block) => rectsOverlap(block, area))
        .map((block) => ({ ...block, ...cropRect(block, area) })),
      ...solid,
    ],
    views: zoneViews(zone.box),
  };
}

/**
 * Looks along the zone from either end. Zones that are full of objects need to
 * be seen from outside instead: from each side, then from each corner.
 */
function zoneViews(zone: Rect): View[] {
  const centre = centreOf(zone);
  const inside = expandRect(zone, -WALL_GAP);
  const outside = expandRect(zone, MARGIN - WALL_GAP);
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

/** Puts the object on the floor by itself, viewed from its front or right-hand side. */
function openObject(node: StoreNode): OpenScene {
  const moved = moveNode(node, -node.box.x, -node.box.y, -node.box.up);
  const { box } = moved;
  const area = expandRect(box, MARGIN);
  const centre = centreOf(box);
  const { objects, racks, solid } = contents(moved);
  return {
    id: node.id,
    name: node.name,
    area,
    floor: area,
    zones: [],
    building: false,
    objects,
    racks,
    blocks: solid,
    views: [
      {
        from: { ...centre, ...inFrontOf(moved) },
        to: { ...centre, up: box.height / 2 },
      },
    ],
  };
}

function inFrontOf({ box, facing }: StoreNode): { x: number } | { y: number } {
  if (facing === 'low') return { y: box.y - VIEWING_DISTANCE };
  if (facing === 'high') return { y: box.y + box.depth + VIEWING_DISTANCE };
  return { x: box.x + box.width + VIEWING_DISTANCE };
}

/** Sorts what is inside a node by how it is drawn. All of it is solid. */
function contents(node: StoreNode): { objects: Block[]; racks: RackBay[]; solid: Block[] } {
  const racks = rackBays(allNodes(node));
  const rackIds = new Set(racks.map((bay) => bay.id));
  const solid = nodeBlocks(node);
  return { objects: solid.filter((block) => !rackIds.has(block.id)), racks, solid };
}

function solidBuilding(layout: Layout): Block[] {
  return [...layout.walls.flatMap((wall) => wallBlocks(wall, layout.size.height)), ...doorLeaves(layout)];
}

/** The name of the place at a point, for the on-screen readout. */
export function placeAt(scene: OpenScene, x: number, y: number): string {
  const zone = scene.zones.find((candidate) => rectContains(candidate.box, x, y));
  if (zone) return zone.name;
  if (scene.id !== 'store') return scene.name;
  return rectContains(scene.floor, x, y) ? 'Corridor' : 'Outside';
}
