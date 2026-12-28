import type { Batch, Position, Rotation } from '../layout/types.ts';

/** The shape of data/parcels.json. */
export interface ParcelList {
  /** The seven kinds of parcel that a truck brings. Each is held in its own way. */
  kinds: Record<string, string>;
  /** What crates of mixed items are packed with. */
  mixes: Record<string, Mix>;
  parcels: Record<string, ParcelSort>;
  /** Ways to load a truck. */
  loads: Record<string, LoadPattern>;
  /** Ways to load a trolley. */
  trolleys: Record<string, LoadPattern>;
}

export interface Mix {
  name: string;
  /** Product categories to choose from. */
  categories: string[];
  /** Only products in this packaging. */
  pack?: string;
  /** How many different products there are, and how many of each. Fewer if they don't fit. */
  products: number;
  units: number;
  /** The type of crate that it goes into, for mixes that no truck brings. */
  into?: string;
  /** Thrown in one by one, instead of packed with care. */
  jumbled?: boolean;
}

/** One sort of parcel, such as a carton of cola. */
export interface ParcelSort {
  /** Key into the kinds. */
  kind: string;
  /** Key into the layout's types. Sacks and packs of bottles are products instead. */
  type?: string;
  /** A product that travels without a crate or carton around it. */
  product?: string;
  /** For crates and boxes: what they can be packed with. */
  mixes?: string[];
  /** For cartons, which hold only one product. */
  holds?: Batch;
}

/** One way to load a truck or trolley. */
export interface LoadPattern {
  name: string;
  about: string;
  /** How many of each sort of parcel, before anyone finds out what fits. */
  parcels?: Record<string, number>;
  /** Uses the parcels of another pattern. */
  like?: string;
}

/** The shape of data/loads.json, which `npm run truck` works out. Lengths are in metres. */
export interface LoadList {
  /** What lies in crates, boxes and bags, by names such as snacks-2 and order-7462-crate. */
  fills: Record<string, SavedFill>;
  /** Several loads for each pattern, for trucks and for trolleys. */
  loads: Record<string, SavedLoad[]>;
}

export interface SavedFill {
  /** Key into the mixes, or the number of the order that it is. */
  mix?: string;
  order?: string;
  products: string[];
  /** See `readItem`. */
  items: number[][];
}

export interface SavedLoad {
  /** Every sort of parcel in the load, with what it is packed with. */
  sorts: { sort: string; fill?: string }[];
  /** See `readItem`. */
  parcels: number[][];
}

/** One parcel in a truck or on a trolley. */
export interface Parcel {
  /** Its sort and a number, such as crate-17. On a trolley, the trolley's own ID comes first. */
  id: string;
  sort: string;
  /** Key into the kinds. */
  kind: string;
  /** What it is packed with, by its name in the list of fills. */
  fill?: string;
  /** For sacks, which of the models of that packet it has. */
  look: number;
  /** Where the middle of its base is in the store. */
  place: Position;
  rotation: Rotation;
  /** The parcels it rests on, and the ones that rest on it. */
  on: string[];
  under: string[];
  /** Whether someone at the door could see what is in it, if it is open at the top. */
  exposed: boolean;
  /** The trolley it is on, if it isn't in a truck. */
  trolley?: string;
  /** Taken out, to look at without the others. */
  alone?: boolean;
}

/** Something that has come to rest in a crate or truck, as saved in data/loads.json. */
export interface SettledItem {
  /** Its place in the list of products or sorts. */
  index: number;
  /** For packets, which of its models it has. For loose pieces, how much bigger than usual it is. */
  look: number;
  /** Measured from the middle of the floor of the crate or truck. */
  place: Position;
  rotation: Rotation;
  /** The items it rests on, by their place in the list. None if it stands on the floor. */
  on: number[];
}
