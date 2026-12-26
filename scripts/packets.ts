import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { Vector3 } from 'three';
import type { Size } from '../src/layout/types.ts';
import type { PileList } from '../src/products/piles.ts';
import type { ProductList } from '../src/products/types.ts';
import { writeModels } from './packets/model-file.ts';
import { makePile, type Arrangement, type SettledPile } from './packets/pile.ts';

// Simulates piles of soft packets and saves them for the app: `npm run packets`.

const file = (path: string): URL => new URL(`../${path}`, import.meta.url);

/** The free space at one shelf location, with a little room at the sides. */
const SPACE = { width: 0.364, depth: 0.42 };
const PILES_OF_EACH = 3;

const ARRANGEMENTS: Record<string, Arrangement> = {
  'chips-bag': { count: 7, across: 2, deep: 1, apart: { x: 0.175, y: 0 }, loose: { x: 0.01, y: 0.03, turn: 0.16 } },
  'small-pouch': { count: 14, across: 2, deep: 2, apart: { x: 0.17, y: 0.195 }, loose: { x: 0.012, y: 0.012, turn: 0.16 } },
  pouch: { count: 8, across: 2, deep: 1, apart: { x: 0.176, y: 0 }, loose: { x: 0.01, y: 0.02, turn: 0.13 } },
  sack: { count: 2, across: 1, deep: 1, apart: { x: 0, y: 0 }, loose: { x: 0.01, y: 0.004, turn: 0.05 } },
};

interface Task {
  pack: string;
  pile: number;
}

if (isMainThread) await main();
else {
  const { pack, pile } = workerData as Task;
  parentPort!.postMessage(simulate(pack, pile));
}

function simulate(pack: string, pile: number): SettledPile {
  const { packs } = JSON.parse(readFileSync(file('data/products.json'), 'utf8')) as ProductList;
  const film = packs[pack]?.film;
  if (!film) throw new Error(`"${pack}" has no film in data/products.json`);
  return makePile(`${pack}-${pile}`, film, ARRANGEMENTS[pack]!, SPACE, pile);
}

async function main(): Promise<void> {
  const packs = Object.keys(ARRANGEMENTS);
  const results = await Promise.all(
    packs.map((pack) => Promise.all(Array.from({ length: PILES_OF_EACH }, (_, i) => inBackground({ pack, pile: i + 1 })))),
  );

  const list: PileList = Object.fromEntries(
    packs.map((pack, i) => {
      const piles = results[i]!;
      const size = typicalSize(piles.flatMap(({ sizes }) => sizes));
      return [pack, { size, grid: piles[0]!.grid, piles: piles.map(({ packets }) => packets) }];
    }),
  );
  writeFileSync(file('data/piles.json'), `${JSON.stringify(list, null, 1).replace(/\{[^{}[\]]*\}/g, oneLine)}\n`);

  const models = results.flat().flatMap(({ grid, packets, surfaces }) =>
    packets.map(({ model }, i) => ({
      name: model,
      grid,
      // Sending them between threads turns vectors into plain objects.
      positions: surfaces[i]!.positions.map(({ x, y, z }) => new Vector3(x, y, z)),
      normals: surfaces[i]!.normals.map(({ x, y, z }) => new Vector3(x, y, z)),
    })),
  );
  const packed = await writeModels(models);
  mkdirSync(file('public/models/'), { recursive: true });
  writeFileSync(file('public/models/packets.glb'), packed);
  console.log(`Saved ${models.length} packets in ${results.flat().length} piles (${Math.round(packed.length / 1000)} kB)`);
}

/** Bent packets measure too small, so the size comes from the straightest ones. */
function typicalSize(sizes: Size[]): Size {
  const straightest = sizes.sort((a, b) => b.width * b.height - a.width * a.height).slice(0, Math.ceil(sizes.length / 4));
  const average = (side: keyof Size): number =>
    Number((straightest.reduce((sum, size) => sum + size[side], 0) / straightest.length).toFixed(3));
  return { width: average('width'), depth: average('depth'), height: average('height') };
}

function inBackground(task: Task): Promise<SettledPile> {
  return new Promise((resolve, reject) => {
    new Worker(new URL(import.meta.url), { workerData: task }).once('message', resolve).once('error', reject);
  });
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ');
}
