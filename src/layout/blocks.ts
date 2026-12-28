import { pigeonholeBoards } from './pigeonholes.ts';
import type { StoreNode } from './tree.ts';
import type { Box, Wall } from './types.ts';

/** A solid coloured box. Used for drawing and for collisions. */
export interface Block extends Box {
  /** The wall or object this block is part of. */
  id: string;
  colour: string;
}

const OUTER_WALL_COLOUR = '#d9d7cf';
const INNER_WALL_COLOUR = '#efeee9';

/** The solid parts of a node and everything inside it. */
export function nodeBlocks(node: StoreNode): Block[] {
  return [...ownBlocks(node), ...node.children.flatMap(nodeBlocks)];
}

/** Splits a wall around its openings, keeping the part above each one. */
export function wallBlocks(wall: Wall, storeHeight: number): Block[] {
  const height = wall.height ?? storeHeight;
  const alongX = wall.width >= wall.depth;
  const start = alongX ? wall.x : wall.y;
  const end = start + (alongX ? wall.width : wall.depth);

  const piece = (from: number, to: number, up: number): Block => ({
    id: wall.id,
    colour: wall.outer ? OUTER_WALL_COLOUR : INNER_WALL_COLOUR,
    x: alongX ? from : wall.x,
    y: alongX ? wall.y : from,
    width: alongX ? to - from : wall.width,
    depth: alongX ? wall.depth : to - from,
    up,
    height: height - up,
  });

  const blocks: Block[] = [];
  let position = start;
  for (const opening of [...(wall.openings ?? [])].sort((a, b) => a.from - b.from)) {
    blocks.push(piece(position, opening.from, 0), piece(opening.from, opening.to, opening.height));
    position = opening.to;
  }
  blocks.push(piece(position, end, 0));
  return blocks.filter(hasVolume);
}

function ownBlocks(node: StoreNode): Block[] {
  if (node.kind !== 'object') return [];
  const colour = node.colour ?? '#888888';
  const { id, box, inside, facing = 'high', pigeonholes: design } = node;
  const parts = design ? pigeonholeBoards({ id, box, facing, design }) : inside ? containerParts(box, inside) : [box];
  return parts.map((part) => ({ ...part, id, colour }));
}

/** The solid parts of a container: the space between its outside and its hollow part. The base comes first. */
export function containerParts(box: Box, inside: Box): Box[] {
  const farX = inside.x + inside.width;
  const farY = inside.y + inside.depth;
  const top = inside.up + inside.height;
  const sides = { up: inside.up, height: box.up + box.height - inside.up };
  return [
    { ...box, height: inside.up - box.up },
    { ...box, ...sides, width: inside.x - box.x },
    { ...box, ...sides, x: farX, width: box.x + box.width - farX },
    { ...box, ...sides, x: inside.x, width: inside.width, depth: inside.y - box.y },
    { ...box, ...sides, x: inside.x, width: inside.width, y: farY, depth: box.y + box.depth - farY },
    { ...inside, up: top, height: box.up + box.height - top },
  ].filter(hasVolume);
}

function hasVolume(box: Box): boolean {
  return Math.min(box.width, box.depth, box.height) > 1e-6;
}
