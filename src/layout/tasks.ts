import data from '../../data/tasks.json' with { type: 'json' };
import type { PlacedObject } from './types.ts';

/** A small job in one place, for practising one skill at a time. */
export interface Task {
  id: string;
  name: string;
  /** What to do, in words. */
  goal: string;
  /** Where it happens: a rack bay, which is opened by itself, or a whole room. */
  place: string;
  /** The shelf location that it is about. */
  target: string;
  /** How many products are at that location to begin with. */
  stock: number;
  /** Things to use. Positions are measured from the corner of the place. */
  objects: PlacedObject[];
}

export const TASKS: Task[] = data;
