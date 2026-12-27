// Gives shelf locations to the products in data/products.json that have none.
// Run it with `npm run shelve` after adding products or racks.
import { readFile, writeFile } from 'node:fs/promises';
import { stockLocations } from '../src/layout/equipment.ts';
import { openScene } from '../src/layout/open-scene.ts';
import { STORE_LAYOUT } from '../src/layout/store-layout.ts';
import { allNodes, buildTree } from '../src/layout/tree.ts';
import type { ProductList } from '../src/products/types.ts';
import { shelve, writePlaces, type Place } from './shelving.ts';

const FILE = new URL('../data/products.json', import.meta.url);

const text = await readFile(FILE, 'utf8');
const { products } = JSON.parse(text) as ProductList;
const newcomers = products.filter(({ locations, zone }) => zone === 'racks' && locations.length === 0);
if (newcomers.length === 0) {
  console.log('Every product already has a place');
} else {
  const taken = new Set(products.flatMap(({ locations }) => locations));
  const fast = new Set(allNodes(buildTree(STORE_LAYOUT)).filter(({ type }) => type === 'rack-bay-fast').map(({ id }) => id));
  const { racks } = openScene(STORE_LAYOUT)!;
  const places = stockLocations({ racks, pallets: [] }, STORE_LAYOUT)
    .filter(({ code }) => !taken.has(code))
    .map((location): Place => ({
      ...location,
      aisle: location.bay.split('-')[0]!,
      // Trays raise the bottom of a location a little, but not its shelf.
      height: STORE_LAYOUT.racks.shelfHeights[Number(location.code.split('-').at(-2)) - 1]!,
      fast: fast.has(location.bay),
    }));

  const chosen = shelve(newcomers, places);
  await writeFile(FILE, writePlaces(text, chosen));
  console.log(`Gave ${[...chosen.values()].flat().length} places to ${newcomers.length} products`);
}
