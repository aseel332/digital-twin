import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { type HeapList, type ProduceHeaps, SHEET_COLUMNS, SHEET_PIXELS, writePiece } from '../src/products/heaps.ts';
import { type Model, writeModels } from './model-file.ts';

// Makes the fruit and vegetables and saves them for the app: `npm run produce`.
// It needs Blender 5.3, as `blender` or at the path in BLENDER.

const file = (path: string): string => fileURLToPath(new URL(`../${path}`, import.meta.url));
const BLENDER = process.env.BLENDER ?? 'blender';
/** Downloaded scans are kept here, so they are only fetched once. */
const SCANS = file('node_modules/.cache/produce-scans');
/** Blender uses one core for most of its work, so several run at once. */
const AT_ONCE = 7;

/** What build.py saves for each kind, next to its shapes and pixels. */
interface Made extends Omit<ProduceHeaps, 'heaps' | 'cover'> {
  name: string;
  cover: ProduceHeaps['cover'] | null;
  /** For each level of detail: the thing itself, and then its cover if it has one. */
  meshes: { points: number; triangles: number }[];
  heaps: { place: [number, number, number]; rotation: [number, number, number, number]; size: number; on: number[] }[][];
}

await fetchScans();
const folder = await mkdtemp(join(tmpdir(), 'produce-'));
try {
  const names = await listNames();
  const groups = Array.from({ length: AT_ONCE }, (_, i) => names.filter((_, index) => index % AT_ONCE === i));
  await Promise.all(groups.map((group) => blender('build.py', SCANS, folder, ...group)));
  const made = await Promise.all(names.map(async (name) => JSON.parse(await readFile(join(folder, `${name}.json`), 'utf8')) as Made));

  const models = (await Promise.all(made.map(readModels))).flat();
  const packed = await writeModels('produce', models);
  await writeFile(file('public/models/produce.glb'), packed);
  await saveSheets(names);
  await writeFile(file('data/heaps.json'), asText(Object.fromEntries(made.map((each) => [each.name, heapsOf(each)]))));
  console.log(`Saved ${names.length} kinds of fruit and vegetables (${Math.round(packed.length / 1000)} kB of models)`);
} finally {
  await rm(folder, { recursive: true });
}

/** Runs one of the scripts in scripts/produce. */
async function blender(script: string, ...values: string[]): Promise<string> {
  const { stdout } = await promisify(execFile)(BLENDER, [
    ...['--background', '--factory-startup', '--python-exit-code', '1', '--python', file(`scripts/produce/${script}`), '--', ...values],
  ], { maxBuffer: 2 ** 26 });
  return stdout;
}

/** Every kind that build.py has a plan for. */
async function listNames(): Promise<string[]> {
  const script = await readFile(file('scripts/produce/build.py'), 'utf8');
  return [...script.matchAll(/^ {4}'([a-z-]+)': \((?:BIN|SHELF),/gm)].map(([, name]) => name!);
}

async function fetchScans(): Promise<void> {
  const list = JSON.parse(await readFile(file('scripts/produce/scans.json'), 'utf8')) as Record<string, { url: string; md5: string }[]>;
  const matches = (data: Uint8Array, md5: string): boolean => createHash('md5').update(data).digest('hex') === md5;
  await Promise.all(
    Object.entries(list).map(async ([scan, files]) => {
      // glTF files expect their pictures in this folder.
      await mkdir(join(SCANS, scan, 'textures'), { recursive: true });
      for (const { url, md5 } of files) {
        const path = join(SCANS, scan, url.endsWith('.jpg') ? 'textures' : '', basename(url));
        const saved = await readFile(path).catch(() => undefined);
        if (saved && matches(saved, md5)) continue;
        const response = await fetch(url);
        const data = new Uint8Array(await response.arrayBuffer());
        if (!response.ok || !matches(data, md5)) throw new Error(`${url} did not download correctly (${response.status})`);
        await writeFile(path, data);
      }
    }),
  );
}

/** One model for each level of detail, named like tomato/0, and spinach/0/film for its bag. */
async function readModels({ name, cover, meshes }: Made): Promise<Model[]> {
  const { buffer, byteOffset } = await readFile(join(folder, `${name}.bin`));
  let at = byteOffset;
  const next = <T>(kind: new (from: ArrayBufferLike, start: number, count: number) => T, count: number): T => {
    const values = new kind(buffer, at, count);
    at += count * 4;
    return values;
  };
  const parts = cover ? 2 : 1;
  return meshes.map(({ points, triangles }, index) => ({
    name: `${name}/${Math.floor(index / parts)}${index % parts === 1 ? `/${cover}` : ''}`,
    positions: next(Float32Array, points * 3),
    normals: next(Float32Array, points * 3),
    uv: next(Float32Array, points * 2),
    triangles: next(Uint32Array, triangles * 3),
  }));
}

/** Puts the textures side by side in one picture, in the same order as data/heaps.json. */
async function saveSheets(names: string[]): Promise<void> {
  const rows = Math.ceil(names.length / SHEET_COLUMNS);
  const [width, height] = [SHEET_COLUMNS * SHEET_PIXELS, rows * SHEET_PIXELS];
  const pixels = Buffer.alloc(width * height * 3, 128);
  for (const [index, name] of names.entries()) {
    const sheet = await readFile(join(folder, `${name}.rgb`));
    const [left, top] = [(index % SHEET_COLUMNS) * SHEET_PIXELS, Math.floor(index / SHEET_COLUMNS) * SHEET_PIXELS];
    for (let row = 0; row < SHEET_PIXELS; row++) {
      sheet.copy(pixels, ((top + row) * width + left) * 3, row * SHEET_PIXELS * 3, (row + 1) * SHEET_PIXELS * 3);
    }
  }
  const raw = join(folder, 'sheets.raw');
  await writeFile(raw, pixels);
  await blender('sheets.py', raw, String(width), String(height), file('public/textures/produce.webp'));
}

function heapsOf({ size, roughness, cover, kept, heaps }: Made): ProduceHeaps {
  const rounded = (value: number): number => Number(value.toFixed(3));
  return {
    size: { width: rounded(size.width), depth: rounded(size.depth), height: rounded(size.height) },
    ...{ roughness, ...(cover && { cover }), kept },
    // Three.js has y up and z to the front.
    heaps: heaps.map((pieces) =>
      pieces.map(({ place: [x, up, y], rotation: [turnX, turnUp, turnY, w], size: scale, on }) =>
        writePiece({ place: { x, y, up }, rotation: { x: turnX, y: turnY, up: turnUp, w }, scale, on }),
      ),
    ),
  };
}

/** One line for each piece. */
function asText(list: HeapList): string {
  return `${JSON.stringify(list, null, 1).replace(/\[[^[\]]*\]|\{[^{}[\]]*\}/g, (part) => part.replace(/\s+/g, ' '))}\n`;
}
