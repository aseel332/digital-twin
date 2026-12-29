import data from '../../data/parcels.json' with { type: 'json' };
import type { LoadPattern, Mix, ParcelList, ParcelSort, SavedFill } from './types.ts';

const LIST = data as ParcelList;

export const PARCEL_KINDS = LIST.kinds;
export const PARCEL_SORTS = LIST.parcels;
export const MIXES = LIST.mixes;
/** The ways to load a truck. */
export const LOAD_PATTERNS = LIST.loads;
export const TROLLEY_PATTERNS = LIST.trolleys;

export function sortOf(name: string): ParcelSort {
  return found(PARCEL_SORTS, name, 'parcel');
}

export function mixOf(name: string): Mix {
  return found(MIXES, name, 'mix');
}

export function patternOf(name: string): LoadPattern {
  return found({ ...LOAD_PATTERNS, ...TROLLEY_PATTERNS }, name, 'load');
}

/** The way to load a truck that has this name, or nothing if there is none. */
export function truckLoadCalled(name: string | null): string | undefined {
  return Object.keys(LOAD_PATTERNS).find((each) => each === name);
}

/** The type of crate or box that a mix is packed into. */
export function containerFor(mix: string): string {
  const type = mixOf(mix).into ?? Object.values(PARCEL_SORTS).find(({ mixes }) => mixes?.includes(mix))?.type;
  if (!type) throw new Error(`No crate or box is packed with "${mix}"`);
  return type;
}

/** What an order is called in data/loads.json, in the crate that it was picked into or in its bag. */
export function orderFill(number: string, into: 'crate' | 'paper-bag'): string {
  return `order-${number}-${into === 'crate' ? 'crate' : 'bag'}`;
}

/** The type of crate, box or bag that something was packed into. */
export function containerOf(name: string, { mix, order }: SavedFill): string {
  if (mix) return containerFor(mix);
  return name === orderFill(order!, 'crate') ? 'crate' : 'paper-bag';
}

/** How many of each sort of parcel a pattern asks for. */
export function parcelsIn(pattern: LoadPattern): Record<string, number> {
  const { parcels, like } = pattern;
  if (parcels) return parcels;
  if (!like) throw new Error(`"${pattern.name}" has no parcels`);
  return parcelsIn(patternOf(like));
}

function found<T>(list: Record<string, T>, name: string, what: string): T {
  const value = list[name];
  if (!value) throw new Error(`There is no ${what} "${name}" in data/parcels.json`);
  return value;
}
