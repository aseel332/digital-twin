import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { containerFor, LOAD_PATTERNS, MIXES, TROLLEY_PATTERNS } from '../src/parcels/parcels.ts';
import type { LoadList, SavedFill, SavedLoad } from '../src/parcels/types.ts';
import type { World } from './truck/physics.ts';

// Packs crates, and loads trucks and trolleys, in a physics simulation:
//   npm run truck                 saves the loads that the app shows, in data/loads.json
//   npm run truck -- shifted 57   writes any other load as a MuJoCo file, to train robots with
//   npm run truck -- snacks-2     does the same for one crate, with every item in it

/** How many crates to pack with each mix. */
const CRATES = 2;
const MORE_CRATES: Partial<Record<string, number>> = { vegetables: 4, milk: 3, rejects: 4 };
/** How many loads to save for each pattern. */
const LOADS = 5;

type Task = { mix: string; number: number } | { pattern: string; seed: number; fills: LoadList['fills'] };

const file = (path: string): URL => new URL(`../${path}`, import.meta.url);

if (!isMainThread) parentPort!.postMessage(await work(workerData as Task));
else if (process.argv.length > 2) await exportWorld(process.argv[2]!, Number(process.argv[3] ?? 1));
else await saveAll();

async function work(task: Task): Promise<SavedFill | SavedLoad> {
  // Only loaded here, so that the main program doesn't start a physics engine it doesn't use.
  if ('mix' in task) {
    const { fillCrate, typeOf } = await import('./truck/fill.ts');
    return fillCrate(task.mix, typeOf(containerFor(task.mix)), task.number).fill;
  }
  return (await loaded(task.pattern, task.seed, task.fills)).load;
}

/** Loads a truck or a trolley, depending on the pattern. */
async function loaded(pattern: string, seed: number, fills: LoadList['fills']): Promise<{ load: SavedLoad; world: World }> {
  if (pattern in TROLLEY_PATTERNS) return (await import('./truck/trolley.ts')).loadTrolley(pattern, seed, fills);
  return (await import('./truck/load.ts')).loadTruck(pattern, seed, fills);
}

async function saveAll(): Promise<void> {
  const crates = Object.keys(MIXES).flatMap((mix) => Array.from({ length: MORE_CRATES[mix] ?? CRATES }, (_, i) => ({ mix, number: i + 1 })));
  const packed = (await inBackground(crates)) as SavedFill[];
  const fills = Object.fromEntries(crates.map(({ mix, number }, i) => [`${mix}-${number}`, packed[i]!]));

  const patterns = [...Object.keys(LOAD_PATTERNS), ...Object.keys(TROLLEY_PATTERNS)];
  const loads = patterns.flatMap((pattern) => Array.from({ length: LOADS }, (_, i) => ({ pattern, seed: i + 1, fills })));
  const results = (await inBackground(loads)) as SavedLoad[];
  const list: LoadList = {
    fills,
    loads: Object.fromEntries(patterns.map((pattern) => [pattern, results.filter((_, i) => loads[i]!.pattern === pattern)])),
  };
  writeFileSync(file('data/loads.json'), asText(list));
  const items = packed.reduce((sum, each) => sum + each.items.length, 0);
  const parcels = results.reduce((sum, each) => sum + each.parcels.length, 0);
  console.log(`Saved ${packed.length} crates with ${items} items, and ${results.length} trucks and trolleys with ${parcels} parcels`);
}

/** Runs tasks side by side, leaving some of the computer free. */
async function inBackground(tasks: Task[]): Promise<(SavedFill | SavedLoad)[]> {
  const results: (SavedFill | SavedLoad)[] = [];
  const waiting = tasks.map((task, i) => ({ task, i }));
  const helper = async (): Promise<void> => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const { task, i } = next;
      results[i] = await new Promise((resolve, reject) => {
        new Worker(new URL(import.meta.url), { workerData: task }).once('message', resolve).once('error', reject);
      });
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 2) }, helper));
  return results;
}

/** Writes one load or crate as a file that MuJoCo can open, in Python or in its own viewer. */
async function exportWorld(name: string, seed: number): Promise<void> {
  if (!existsSync(file('data/loads.json'))) throw new Error('Run "npm run truck" first');
  const { fills } = JSON.parse(readFileSync(file('data/loads.json'), 'utf8')) as LoadList;
  const { toMujoco } = await import('./truck/physics.ts');
  const { crateWorld, typeOf } = await import('./truck/fill.ts');
  const fill = fills[name];
  const patterns = [...Object.keys(LOAD_PATTERNS), ...Object.keys(TROLLEY_PATTERNS)];
  if (!fill && !patterns.includes(name)) {
    throw new Error(`There is no load or crate "${name}". Choose from ${[...patterns, ...Object.keys(fills)].join(', ')}`);
  }
  if (!Number.isInteger(seed) || seed < 1) throw new Error('The number of a load is a whole number from 1');
  const world = fill ? crateWorld(name, typeOf(containerFor(fill.mix)), fill) : (await loaded(name, seed, fills)).world;
  mkdirSync(file('exports/'), { recursive: true });
  const path = file(`exports/${world.name}.xml`);
  writeFileSync(path, toMujoco(world));
  console.log(`Saved ${world.bodies.length} things in ${fileURLToPath(path)}`);
}

/** One line for each item and parcel. */
function asText(list: LoadList): string {
  return `${JSON.stringify(list, null, 1).replace(/\[[^[\]]*\]|\{[^{}[\]]*\}/g, (part) => part.replace(/\s+/g, ' '))}\n`;
}
