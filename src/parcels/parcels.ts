import data from '../../data/parcels.json' with { type: 'json' };
import type { LoadPattern, Mix, ParcelList, ParcelSort } from './types.ts';

const LIST = data as ParcelList;

export const PARCEL_KINDS = LIST.kinds;
export const PARCEL_SORTS = LIST.parcels;
export const MIXES = LIST.mixes;
export const LOAD_PATTERNS = LIST.loads;

export function sortOf(name: string): ParcelSort {
  return found(PARCEL_SORTS, name, 'parcel');
}

export function mixOf(name: string): Mix {
  return found(MIXES, name, 'mix');
}

export function patternOf(name: string): LoadPattern {
  return found(LOAD_PATTERNS, name, 'load');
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
