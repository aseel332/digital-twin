// Gives shelf locations to the products in data/products.json that have none.
// Run it with `npm run shelve` after adding products or racks.
import { readFile, writeFile } from 'node:fs/promises';
import { stockLocations, trayAt } from '../src/layout/equipment.ts';
import { openScene } from '../src/layout/open-scene.ts';
import { STORE_LAYOUT } from '../src/layout/store-layout.ts';
import { allNodes, buildTree } from '../src/layout/tree.ts';
import { heapsOf, packOf } from '../src/products/catalogue.ts';
import type { Product, ProductList } from '../src/products/types.ts';
import { isHeavy, isLow, shelve, writePlaces, type Place } from './shelving.ts';

const FILE = new URL('../data/products.json', import.meta.url);

const text = await readFile(FILE, 'utf8');
const { products } = JSON.parse(text) as ProductList;
const newcomers = products.filter(({ locations, zone }) => zone !== 'bulky' && locations.length === 0);
if (newcomers.length === 0) {
  console.log('Every product already has a place');
} else {
  const taken = new Set(products.flatMap(({ locations }) => locations));
  const fast = new Set(allNodes(buildTree(STORE_LAYOUT)).filter(({ type }) => type === 'rack-bay-fast').map(({ id }) => id));
  const { racks } = openScene(STORE_LAYOUT)!;
  const zones = new Map(STORE_LAYOUT.zones.flatMap(({ id, objects = [] }) => objects.map((object) => [object.id, id] as const)));
  const heights = new Map(racks.map(({ id, rack }) => [id, rack.shelfHeights]));
  const places = stockLocations({ racks, pallets: [] }, STORE_LAYOUT)
    .filter(({ code }) => !taken.has(code))
    .map((location): Place => ({
      ...location,
      aisle: location.bay.split('-')[0]!,
      // Trays raise the bottom of a location a little, but not its shelf.
      height: heights.get(location.bay)![Number(location.code.split('-').at(-2)) - 1]!,
      fast: fast.has(location.bay),
    }));

  /** Which part of the store a product or place belongs to. Only the same parts go together. */
  const partOf = (zone: string, inBin: boolean, low: boolean): string =>
    inBin ? `${zone}, in bins` : zone === 'produce' ? `${zone}, ${low ? 'low' : 'high'} shelves` : zone;
  const partForPlace = (place: Place): string =>
    partOf(zones.get(place.bay) ?? 'racks', trayAt(place, STORE_LAYOUT.racks) === 'blue-bin', isLow(place));
  const partForProduct = (product: Product): string => {
    const loose = packOf(product).shape === 'produce';
    // Ice cream tubs would roll about on an icy shelf.
    const inBin = loose ? heapsOf(product).kept === 'bin' : product.zone === 'freezer' && product.pack === 'tub';
    return partOf(product.zone, inBin, isHeavy(product));
  };
  const placesIn = Map.groupBy(places, partForPlace);
  const chosen = new Map(
    [...Map.groupBy(newcomers, partForProduct)].flatMap(([part, own]) => [...shelve(own, placesIn.get(part) ?? [])]),
  );
  await writeFile(FILE, writePlaces(text, chosen));
  console.log(`Gave ${[...chosen.values()].flat().length} places to ${newcomers.length} products`);
}
