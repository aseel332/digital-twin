import { nodeBlocks, wallBlocks, type Block } from './blocks.ts';
import { centreOf, expandRect, rectContains, rectsOverlap } from './geometry.ts';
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

/** The parts worth offering in a menu: the store, its zones, and full containers. */
export function sceneChoices(layout: Layout): { id: string; name: string }[] {
  return allNodes(buildTree(layout))
    .filter((node) => node.kind !== 'object' || node.children.length > 0)
    .map(({ id, name }) => ({ id, name }));
}

function openStore(layout: Layout, store: StoreNode): OpenScene {
  return {
    id: store.id,
    name: store.name,
    area: layout.site,
    floor: store.box,
    zones: store.children,
    blocks: [...allWalls(layout), ...nodeBlocks(store)],
    // Straight ahead to the far wall, so the view is almost level.
    views: [
      { from: layout.spawn, to: { x: layout.size.width, y: layout.spawn.y, up: LOOK_HEIGHT } },
    ],
  };
}

/** Keeps the zone's place on the floor plan, with the walls around it. */
function openZone(layout: Layout, zone: StoreNode): OpenScene {
  const area = expandRect(zone.box, MARGIN);
  return {
    id: zone.id,
    name: zone.name,
    area,
    floor: area,
    zones: [zone],
    blocks: [
      ...allWalls(layout)
        .filter((wall) => rectsOverlap(wall, area))
        .map((wall) => ({ ...wall, ...cropRect(wall, area) })),
      ...nodeBlocks(zone),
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

/** Puts the object on the floor by itself, viewed from its right-hand side. */
function openObject(node: StoreNode): OpenScene {
  const moved = moveNode(node, -node.box.x, -node.box.y, -node.box.up);
  const { box } = moved;
  const area = expandRect(box, MARGIN);
  const centre = centreOf(box);
  return {
    id: node.id,
    name: node.name,
    area,
    floor: area,
    zones: [],
    blocks: nodeBlocks(moved),
    views: [
      {
        from: { x: box.width + VIEWING_DISTANCE, y: centre.y },
        to: { ...centre, up: box.height / 2 },
      },
    ],
  };
}

function allWalls(layout: Layout): Block[] {
  return layout.walls.flatMap((wall) => wallBlocks(wall, layout.size.height));
}

function cropRect(rect: Rect, to: Rect): Rect {
  const x = Math.max(rect.x, to.x);
  const y = Math.max(rect.y, to.y);
  return {
    x,
    y,
    width: Math.min(rect.x + rect.width, to.x + to.width) - x,
    depth: Math.min(rect.y + rect.depth, to.y + to.depth) - y,
  };
}

/** The name of the place at a point, for the on-screen readout. */
export function placeAt(scene: OpenScene, x: number, y: number): string {
  const zone = scene.zones.find((candidate) => rectContains(candidate.box, x, y));
  if (zone) return zone.name;
  if (scene.id !== 'store') return scene.name;
  return rectContains(scene.floor, x, y) ? 'Corridor' : 'Outside';
}
