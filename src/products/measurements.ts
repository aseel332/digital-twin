import data from '../../data/measurements.json' with { type: 'json' };

/** How sure a number is: measured on a real thing by us, published by someone else, or worked out and guessed. */
export type Basis = 'measured' | 'published' | 'estimate';

interface Origin {
  basis: Basis;
  /** Where it was published. */
  source?: string;
  /** What was measured, or how it was worked out. */
  about: string;
}

/** How well two surfaces grip each other. */
export interface Grip extends Origin {
  /** The sideways force that makes one slide over the other, as a share of the force that presses them together. */
  grip: number;
}

/** The shape of data/measurements.json. */
interface MeasurementList {
  /** What things are made of on the outside. */
  surfaces: Record<string, string>;
  grips: (Grip & { between: string[] })[];
  /** For parcels, by their type or product: how it is known what they weigh. */
  weights: Record<string, Origin>;
}

const LIST = data as MeasurementList;

export const SURFACES = LIST.surfaces;
export const GRIPS = LIST.grips;
export const WEIGHTS = LIST.weights;

/** Written in the list instead of a surface, for materials that grip everything about as well. */
const ANYTHING = 'anything';

/**
 * How well two surfaces grip each other, in either order. Pairs that are not in
 * the list grip as well as the slipperier of the two does on itself.
 */
export function gripBetween(one: string, other: string): Grip {
  for (const surface of [one, other]) if (!SURFACES[surface]) throw new Error(`There is no surface "${surface}" in data/measurements.json`);
  const known = listed(one, other) ?? slipperier(listed(one, ANYTHING), listed(other, ANYTHING));
  if (known) return known;
  const { grip } = slipperier(listed(one, one), listed(other, other))!;
  return { grip, basis: 'estimate', about: 'The slipperier of the two decides' };
}

function listed(one: string, other: string): Grip | undefined {
  return GRIPS.find(({ between: [a, b] }) => (a === one && b === other) || (a === other && b === one));
}

function slipperier(one: Grip | undefined, other: Grip | undefined): Grip | undefined {
  return one && other ? (one.grip <= other.grip ? one : other) : one ?? other;
}
