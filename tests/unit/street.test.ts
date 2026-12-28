import { describe, expect, it } from 'vitest';
import { boxContains, boxesOverlap, expandRect } from '../../src/layout/geometry.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { neighbour, SHOPS, streetOf } from '../../src/layout/street.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import type { Box } from '../../src/layout/types.ts';
import { inkOn } from '../../src/products/pen.ts';

const street = streetOf(layout);
const { site, size } = layout;

describe('the street', () => {
  it('closes the view from the truck yard too, with houses across the lane behind it and walls on both sides', () => {
    const upTo = (x: number, y: number): number => Math.max(0, ...street.parts.filter((part) => x > part.x && x < part.x + part.width && y > part.y && y < part.y + part.depth).map(({ up, height }) => up + height));
    for (let y = site.y - 10; y < site.y + site.depth + 10; y += 0.5) expect(upTo(site.x - 5, y), String(y)).toBeGreaterThan(6);
    for (const y of [site.y - 0.07, site.y + site.depth + 0.07]) {
      for (let x = site.x + 0.1; x < size.width; x += 0.5) expect(upTo(x, y), `${x}, ${y}`).toBeGreaterThan(2.3);
    }
    // Trucks have to get in.
    for (let y = 0; y < size.depth; y += 0.5) expect(upTo(site.x - 1, y)).toBeLessThan(0.1);
  });

  it('stays outside the store, and nobody can walk through the house next to it', () => {
    const solid = neighbour(layout);
    // As high as a person, on the ground that belongs to the store.
    const walked: Box = { ...site, up: 0, height: 1.75 };
    const reached = street.parts.filter((part) => boxesOverlap(part, walked));
    expect(reached.length).toBeGreaterThan(10);
    for (const part of reached) {
      const { x, y } = { x: Math.max(part.x, site.x), y: Math.max(part.y, site.y) };
      const own = { ...part, x, y, up: 0, height: 1, width: part.x + part.width - x, depth: Math.min(part.y + part.depth, site.y + site.depth) - y };
      expect(boxContains({ ...solid, ...expandRect(solid, 0.001) }, own), JSON.stringify(part)).toBe(true);
    }
    const store: Box = { x: 0, y: 0, up: 0.01, ...size };
    expect([...street.parts, solid].filter((part) => boxesOverlap(part, store))).toEqual([]);
    expect(openScene(layout)!.blocks.find(({ id }) => id === 'neighbour')).toMatchObject(solid);
    for (const { x, radius } of street.trees) expect(x - radius).toBeGreaterThan(site.x + site.width);
  });

  it('is always the same, and has only parts with a size and a colour', () => {
    expect(streetOf(layout)).toEqual(street);
    for (const { width, depth, height, colour, x, y, up } of street.parts) {
      expect(Math.min(width, depth, height)).toBeGreaterThan(0);
      expect([x, y, up].every(Number.isFinite)).toBe(true);
      expect(colour).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('closes the view at both ends, and across the road', () => {
    const walls = street.parts.filter(({ x, width, height }) => x + width > size.width + 6 && width > 20 && height > 5);
    expect(walls.map(({ y }) => y > size.depth).toSorted()).toEqual([false, true]);
    // From the door, some house stands behind every place across the road.
    const houses = street.parts.filter(({ x, height }) => x > site.x + site.width + 6 && height > 3);
    for (let y = -20; y < size.depth + 20; y += 0.5) {
      expect(houses.some((house) => house.y <= y && y <= house.y + house.depth), String(y)).toBe(true);
    }
  });

  it('has shops with boards that can be read, and no two of the same next to each other', () => {
    expect(street.boards.length).toBeGreaterThan(10);
    const across = street.boards.filter(({ facing }) => facing === 'left').toSorted((a, b) => a.y - b.y);
    across.slice(1).forEach(({ shop }, i) => expect(shop).not.toBe(across[i]!.shop));
    for (const { colour, title, local } of SHOPS) {
      expect(inkOn(colour)).toMatch(/^#/);
      expect(title).toMatch(/^[A-Z ]+$/);
      expect(local).toMatch(/^[\u0900-\u097f ]+$/);
    }
  });

  it('hangs its cables high above the road', () => {
    for (const { from, to, sag } of street.cables) expect(Math.min(from.up, to.up) - sag).toBeGreaterThan(4.5);
  });
});
