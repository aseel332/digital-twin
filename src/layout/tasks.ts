import data from '../../data/tasks.json' with { type: 'json' };
import type { LoadChoice } from '../parcels/truck.ts';
import type { PlacedObject } from './types.ts';

/** A small job in one place, for practising one skill at a time. */
export interface Task {
  id: string;
  name: string;
  /** What to do, in words. */
  goal: string;
  /** Where it happens: a rack, table or truck, which is opened by itself, or a whole room. Without one, everything stands on a plain floor. */
  place?: string;
  /** What it is about: a shelf location, a pigeonhole, a parcel or a crate. */
  target: string;
  /** For crates: the only product in it that matters. */
  product?: string;
  /** How many products are at the shelf location to begin with. */
  stock?: number;
  /** How the truck is loaded. */
  load?: LoadChoice;
  /** Things to use. Positions are measured from the corner of the place. */
  objects: PlacedObject[];
}

export const TASKS = data as Task[];
