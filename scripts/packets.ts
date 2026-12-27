import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import type { Size } from '../src/layout/types.ts';
import { packetTriangles, type PileList } from '../src/products/piles.ts';
import type { ProductList } from '../src/products/types.ts';
import { writeModels } from './model-file.ts';
import { makePile, rows, type Arrangement, type Place, type SettledPile } from './packets/pile.ts';
import type { Space } from './packets/simulation.ts';

// Simulates piles of soft packets and saves them for the app: `npm run packets`.

const file = (path: string): URL => new URL(`../${path}`, import.meta.url);

/** The free space at one shelf location, with a little room at the sides. */
const SHELF = { width: 0.364, depth: 0.42 };
const PALLET = { width: 0.98, depth: 1.18 };

/** The biggest sacks lie three to a layer, and every other layer is turned around, so that they hold each other in place. */
const INTERLOCKED: Place[] = [
  { x: -0.225, y: -0.215, turn: 0 },
  { x: 0.225, y: -0.215, turn: 0 },
  { x: 0, y: 0.365, turn: Math.PI / 2 },
];
const TURNED_AROUND = INTERLOCKED.map(({ x, y, turn }) => ({ x: -x, y: -y, turn: turn + Math.PI }));

/** `piles` is how many different ones to make. Few places hold the biggest sacks, so they need fewer. */
const ARRANGEMENTS: Record<string, Arrangement & { space: Space; piles: number }> = {
  'chips-bag': { count: 7, layers: [rows(2, 1, { x: 0.175, y: 0 })], loose: { x: 0.01, y: 0.03, turn: 0.16 }, space: SHELF, piles: 3 },
  'small-pouch': { count: 14, layers: [rows(2, 2, { x: 0.17, y: 0.195 })], loose: { x: 0.012, y: 0.012, turn: 0.16 }, space: SHELF, piles: 3 },
  'milk-pouch': { count: 12, layers: [rows(2, 2, { x: 0.17, y: 0.2 })], loose: { x: 0.012, y: 0.01, turn: 0.14 }, space: SHELF, piles: 3 },
  pouch: { count: 8, layers: [rows(2, 1, { x: 0.176, y: 0 })], loose: { x: 0.01, y: 0.02, turn: 0.13 }, space: SHELF, piles: 3 },
  sack: { count: 2, layers: [rows(1, 1, { x: 0, y: 0 })], loose: { x: 0.01, y: 0.004, turn: 0.05 }, space: SHELF, piles: 3 },
  'bag-10kg': {
    ...{ count: 12, layers: [rows(1, 2, { x: 0, y: 0.555 })], loose: { x: 0.02, y: 0.015, turn: 0.06 } },
    space: { width: PALLET.width / 2, depth: PALLET.depth },
    piles: 2,
  },
  'sack-25kg': {
    ...{ count: 15, layers: [INTERLOCKED, TURNED_AROUND], loose: { x: 0.012, y: 0.012, turn: 0.04 } },
    space: PALLET,
    piles: 2,
  },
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
  const plan = ARRANGEMENTS[pack]!;
  return makePile(`${pack}-${pile}`, film, plan, plan.space, pile);
}

async function main(): Promise<void> {
  const packs = Object.keys(ARRANGEMENTS);
  const results = await Promise.all(
    Object.entries(ARRANGEMENTS).map(([pack, { piles }]) =>
      Promise.all(Array.from({ length: piles }, (_, i) => inBackground({ pack, pile: i + 1 }))),
    ),
  );

  const list: PileList = Object.fromEntries(
    packs.map((pack, i) => {
      const piles = results[i]!;
      const size = typicalSize(piles.flatMap(({ sizes }) => sizes));
      return [pack, { size, grid: piles[0]!.grid, piles: piles.map(({ packets }) => packets) }];
    }),
  );
  writeFileSync(file('data/piles.json'), `${JSON.stringify(list, null, 1).replace(/\{[^{}[\]]*\}/g, oneLine)}\n`);

  const flat = (vectors: { x: number; y: number; z: number }[]): number[] => vectors.flatMap(({ x, y, z }) => [x, y, z]);
  const models = results.flatMap((piles) => {
    // Packets made from the same film share one list of triangles.
    const triangles = packetTriangles(piles[0]!.grid);
    return piles.flatMap(({ packets, surfaces }) =>
      packets.map(({ model }, i) => ({
        ...{ name: model, triangles },
        ...{ positions: flat(surfaces[i]!.positions), normals: flat(surfaces[i]!.normals) },
      })),
    );
  });
  const packed = await writeModels('packets', models);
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
