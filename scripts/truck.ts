import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { ORDERS } from '../src/orders/orders.ts';
import { containerFor, containerOf, LOAD_PATTERNS, MIXES, orderFill, TROLLEY_PATTERNS } from '../src/parcels/parcels.ts';
import type { LoadList, SavedFill, SavedLoad } from '../src/parcels/types.ts';
import type { World } from './truck/physics.ts';

// Packs crates, and loads trucks and trolleys, in a physics simulation:
//   npm run truck                 saves the loads that the app shows, in data/loads.json
//   npm run truck -- shifted 2    writes a saved load as a MuJoCo file, which is what the robot unloads
//   npm run truck -- shifted 57   makes any other load and writes that
//   npm run truck -- snacks-2     does the same for one crate, with every item in it
//   npm run truck -- order-7462-bag   and for an order, in its crate or in its bag

/** How many crates to pack with each mix. */
const CRATES = 2;
const MORE_CRATES: Partial<Record<string, number>> = { vegetables: 4, milk: 3, rejects: 4 };
/** How many loads to save for each pattern. */
const LOADS = 5;

type Task = { mix: string; number: number } | { order: string; into: 'crate' | 'paper-bag' } | Loading;
type Loading = { pattern: string; seed: number; fills: LoadList['fills']; attempt: number };

const file = (path: string): URL => new URL(`../${path}`, import.meta.url);

if (!isMainThread) parentPort!.postMessage(await work(workerData as Task));
else if (process.argv.length > 2) await exportWorld(process.argv[2]!, Number(process.argv[3] ?? 1));
else await saveAll();

async function work(task: Task): Promise<SavedFill | SavedLoad | undefined> {
  // Only loaded here, so that the main program doesn't start a physics engine it doesn't use.
  if ('mix' in task) {
    const { fillCrate, typeOf } = await import('./truck/fill.ts');
    return fillCrate(task.mix, typeOf(containerFor(task.mix)), task.number).fill;
  }
  if ('order' in task) return (await import('./truck/fill.ts')).fillOrder(task.order, task.into).fill;
  const { pattern, seed, attempt, fills } = task;
  if (pattern in TROLLEY_PATTERNS) return (await import('./truck/trolley.ts')).loadTrolley(pattern, seed, fills).load;
  return (await import('./truck/load.ts')).tryTruck(pattern, seed, attempt, fills)?.load;
}

async function saveAll(): Promise<void> {
  const crates = Object.keys(MIXES).flatMap((mix) => Array.from({ length: MORE_CRATES[mix] ?? CRATES }, (_, i) => ({ mix, number: i + 1 })));
  // Orders in closed bags can't be seen, so only the others are packed for real.
  const orders = Object.keys(ORDERS)
    .filter((order) => ['picked', 'packing'].includes(ORDERS[order]!.stage))
    .flatMap((order) => (['crate', 'paper-bag'] as const).map((into) => ({ order, into })));
  const packed = await packAll([...crates, ...orders]);
  const names = [...crates.map(({ mix, number }) => `${mix}-${number}`), ...orders.map(({ order, into }) => orderFill(order, into))];
  const fills = Object.fromEntries(names.map((name, i) => [name, packed[i]!]));

  const patterns = [...Object.keys(LOAD_PATTERNS), ...Object.keys(TROLLEY_PATTERNS)];
  const loads = patterns.flatMap((pattern) => Array.from({ length: LOADS }, (_, i) => ({ pattern, seed: i + 1, fills })));
  const results = await loadAll(loads);
  const list: LoadList = {
    fills,
    loads: Object.fromEntries(patterns.map((pattern) => [pattern, results.filter((_, i) => loads[i]!.pattern === pattern)])),
  };
  writeFileSync(file('data/loads.json'), asText(list));
  const items = packed.reduce((sum, each) => sum + each.items.length, 0);
  const parcels = results.reduce((sum, each) => sum + each.parcels.length, 0);
  console.log(`Saved ${packed.length} crates and bags with ${items} items, and ${results.length} trucks and trolleys with ${parcels} parcels`);
}

/**
 * Tries every load until it works. Badly packed ones often need many tries, so
 * helpers with nothing else to do try the next one already. The first try that
 * works counts, so the result is the same on every computer.
 */
async function loadAll(loads: Omit<Loading, 'attempt'>[]): Promise<SavedLoad[]> {
  const { MOST_TRIES } = await import('./truck/load.ts');
  // Trolleys do all of their tries in one go.
  const triesFor = (pattern: string): number => (pattern in TROLLEY_PATTERNS ? 1 : MOST_TRIES);
  const all = loads.map((load) => ({ load, next: 0, works: triesFor(load.pattern), result: undefined as SavedLoad | undefined, running: new Map<number, Worker>() }));
  await sideBySide(async () => {
    const [state] = all.filter(({ next, works }) => next < works).toSorted((a, b) => a.running.size - b.running.size);
    if (!state) return false;
    const attempt = state.next++;
    const { worker, result } = start({ ...state.load, attempt });
    state.running.set(attempt, worker);
    const load = (await result) as SavedLoad | undefined;
    state.running.delete(attempt);
    if (load && attempt < state.works) {
      Object.assign(state, { works: attempt, result: load });
      for (const [later, other] of state.running) if (later > attempt) void other.terminate();
    }
    return true;
  });
  return all.map(({ load: { pattern, seed }, result }) => {
    if (!result) throw new Error(`Nothing works for load "${pattern}" ${seed}`);
    return result;
  });
}

async function packAll(tasks: Task[]): Promise<SavedFill[]> {
  const results: SavedFill[] = [];
  let next = 0;
  await sideBySide(async () => {
    const i = next++;
    if (i < tasks.length) results[i] = (await start(tasks[i]!).result) as SavedFill;
    return i < tasks.length;
  });
  return results;
}

/** Lets helpers work until there is nothing left to do, and leaves some of the computer free. */
async function sideBySide(help: () => Promise<boolean>): Promise<void> {
  const helper = async (): Promise<void> => {
    while (await help());
  };
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 2) }, helper));
}

/** Does a task in the background. The result is empty if it is stopped, or if a load doesn't work. */
function start(task: Task): { worker: Worker; result: Promise<SavedFill | SavedLoad | undefined> } {
  const worker = new Worker(new URL(import.meta.url), { workerData: task });
  return { worker, result: new Promise((resolve, reject) => worker.once('message', resolve).once('error', reject).once('exit', () => resolve(undefined))) };
}

/** Writes one load or crate as a file that MuJoCo can open, in Python or in its own viewer. */
async function exportWorld(name: string, seed: number): Promise<void> {
  if (!existsSync(file('data/loads.json'))) throw new Error('Run "npm run truck" first');
  const { fills, loads } = JSON.parse(readFileSync(file('data/loads.json'), 'utf8')) as LoadList;
  const { toMujoco } = await import('./truck/physics.ts');
  const { crateWorld, typeOf } = await import('./truck/fill.ts');
  const fill = fills[name];
  const patterns = [...Object.keys(LOAD_PATTERNS), ...Object.keys(TROLLEY_PATTERNS)];
  if (!fill && !patterns.includes(name)) {
    throw new Error(`There is no load or crate "${name}". Choose from ${[...patterns, ...Object.keys(fills)].join(', ')}`);
  }
  if (!Number.isInteger(seed) || seed < 1) throw new Error('The number of a load is a whole number from 1');
  const world = fill ? crateWorld(name, typeOf(containerOf(name, fill)), fill) : await savedWorld(name, seed, fills, loads[name]![seed - 1]);
  mkdirSync(file('exports/'), { recursive: true });
  const path = file(`exports/${world.name}.xml`);
  writeFileSync(path, toMujoco(world));
  console.log(`Saved ${world.bodies.length} things in ${fileURLToPath(path)}`);
}

/** The load that the store shows too, if it is one of those. Any other is made now. */
async function savedWorld(pattern: string, seed: number, fills: LoadList['fills'], load: SavedLoad | undefined): Promise<World> {
  const { worldOf } = await import('./truck/load.ts');
  const trolley = pattern in TROLLEY_PATTERNS;
  return worldOf(`${pattern}-${seed}`, load ?? (await loadAll([{ pattern, seed, fills }]))[0]!, fills, ...(trolley ? [(await import('./truck/trolley.ts')).trolleyParts()] : []));
}

/** One line for each item and parcel. */
function asText(list: LoadList): string {
  return `${JSON.stringify(list, null, 1).replace(/\[[^[\]]*\]|\{[^{}[\]]*\}/g, (part) => part.replace(/\s+/g, ' '))}\n`;
}
