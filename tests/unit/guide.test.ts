import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { viewpoints } from '../../src/layout/cameras.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { TASKS } from '../../src/layout/tasks.ts';
import { LOAD_PATTERNS } from '../../src/parcels/parcels.ts';
import { gripBetween } from '../../src/products/measurements.ts';
import { TOUR } from '../../src/player/tour.ts';
import { QUALITY_LEVELS } from '../../src/world/quality.ts';

const FILES = ['README.md', 'AGENTS.md', 'docs/guide.md', 'docs/3d-build-plan.md', 'docs/darkstore-plan.md', 'docs/robot-plan.md'];
const textOf = (file: string): string => readFileSync(file, 'utf8');
const guide = textOf('docs/guide.md');

/** Every value that the guide gives to one part of an address. */
const addressed = (name: string): string[] => [...new Set([...guide.matchAll(new RegExp(`[?&]${name}=([\\w-]+)`, 'g'))].map((match) => match[1]!))];
/** What GitHub calls the heading in a link. */
const anchors = (file: string): string[] => [...textOf(file).matchAll(/^#+ (.+)$/gm)].map((match) => match[1]!.toLowerCase().replaceAll(/[^\w\- ]/g, '').replaceAll(' ', '-'));

describe('the guide', () => {
  it('opens scenes, cameras, loads and levels that exist', () => {
    expect(addressed('scene').length).toBeGreaterThan(10);
    expect(addressed('scene').filter((id) => !openScene(layout, id))).toEqual([]);
    expect(addressed('camera').filter((id) => !viewpoints(layout).some((view) => view.id === id))).toEqual([]);
    expect(addressed('load').filter((id) => !(id in LOAD_PATTERNS))).toEqual([]);
    expect(addressed('quality').toSorted()).toEqual([...QUALITY_LEVELS].toSorted());
  });

  it('knows every job and every security camera', () => {
    expect(TASKS.filter(({ id }) => !addressed('scene').includes(id)).map(({ id }) => id)).toEqual([]);
    expect(layout.fittings.cctv.filter(({ id }) => !addressed('camera').includes(id)).map(({ id }) => id)).toEqual([]);
  });

  it('counts the views and the stops of the tour right', () => {
    expect(guide).toContain(`There are ${layout.cameras.length} fixed views`);
    expect(guide).toContain(`stops at ${TOUR.length} places`);
  });

  it('has the grips that the simulation uses, and marks the estimates', () => {
    const surfaces = { 'Truck floor': 'wood', Crate: 'plastic', Carton: 'cardboard', Sack: 'woven', 'Pack in film': 'film', 'Insulated box': 'foam' };
    const [head, , ...rows] = guide.split('\n').slice(guide.split('\n').findIndex((line) => line.startsWith('| | Truck floor'))).slice(0, 7);
    const cells = (line: string): string[] => line.split('|').slice(1, -1).map((cell) => cell.trim().replaceAll('**', ''));
    const [, ...columns] = cells(head!);
    expect(columns).toEqual(Object.keys(surfaces));
    expect(rows.map((row) => cells(row)[0])).toEqual(columns.slice(1));
    for (const [name, ...grips] of rows.map(cells)) {
      const expected = columns.map((column) => gripBetween(surfaces[name as keyof typeof surfaces], surfaces[column as keyof typeof surfaces]));
      expect(grips, name).toEqual(expected.map(({ grip, basis }) => `${grip}${basis === 'estimate' ? '*' : ''}`));
    }
  });
});

it('uses only commands that exist', () => {
  const { scripts } = JSON.parse(textOf('package.json')) as { scripts: Record<string, string> };
  const used = new Set(FILES.flatMap((file) => [...textOf(file).matchAll(/npm run ([\w:-]+)/g)].map((match) => match[1]!)));
  expect(used.size).toBeGreaterThan(8);
  expect([...used].filter((name) => !scripts[name])).toEqual([]);
});

describe.each(FILES)('links in %s', (file) => {
  const links = [...textOf(file).matchAll(/\]\((?!https?:)([^)]+)\)/g)].map((match) => match[1]!);

  it('lead to files and headings that exist', () => {
    for (const link of links) {
      const [path, heading] = link.split('#') as [string, string?];
      const target = path ? join(dirname(file), path) : file;
      expect(existsSync(target), link).toBe(true);
      if (heading) expect(anchors(target), link).toContain(heading);
    }
  });
});
