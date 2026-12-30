import type { Batch, Size } from '../layout/types.ts';

/** The shape of data/products.json. Lengths are in metres and weights in kilograms. */
export interface ProductList {
  packs: Record<string, Pack>;
  products: Product[];
}

/** What all products in the same kind of packaging have in common. */
export interface Pack {
  name: string;
  /** A case is a block of bottles in clear film. Produce is fruit and vegetables, loose or in clear bags and nets. */
  shape: 'box' | 'bottle' | 'can' | 'spray' | 'jar' | 'tub' | 'water-jar' | 'packet' | 'case' | 'produce';
  /** What it is made of where it touches other things, which decides how well it grips them. A key into the surfaces in data/measurements.json. */
  surface: string;
  /** Height of the balance point, as a share of the whole height. */
  balance: number;
  /** The most weight it can carry on top. */
  carries: number;
  fragile: boolean;
  /** Must stay the right way up. */
  upright: boolean;
  /** Made of woven strips that let air through, so suction doesn't hold it. */
  woven?: boolean;
  /** Only for packets. Changing it means running `npm run packets` again. */
  film?: FilmDesign;
}

/** The bag that a packet is made from. */
export interface FilmDesign {
  /** The size of the empty bag, lying flat. */
  width: number;
  length: number;
  /** In litres. */
  holds: number;
  /** The contents were pressed flat in a carton, to at most this thickness. */
  thickness: number;
}

export interface Product {
  id: string;
  /** EAN-13. Codes that start with 20 are kept for use inside one shop, so no real product has them. */
  barcode: string;
  brand: string;
  name: string;
  /** The name in Hindi. */
  localName: string;
  category: string;
  /** Key into the packs. */
  pack: string;
  /** Standing up, with the front facing the customer. For produce, one typical piece as it lies. */
  size: Size;
  /** With packaging. For produce, one typical piece. */
  weight: number;
  /** What is inside, as printed on the pack. */
  net: string;
  /** In rupees. */
  price: number;
  /** How many are sold on a busy day. These are guesses, for placing best sellers near the packing tables. */
  sales: number;
  /** Food carries a mark that says whether it is vegetarian. */
  food: boolean;
  /** Left out for everything that is. */
  vegetarian?: false;
  /** The zone where it is stored. */
  zone: string;
  colours: {
    main: string;
    accent: string;
    /** The bottle or jar itself, with whatever shows through it. In packets, what shows through a window. */
    body?: string;
    cap?: string;
  };
  /** Everything with a print has one. */
  picture?: Picture;
  /** For cases: the bottles inside. */
  holds?: Batch;
  /** The shelf or pallet locations that hold it. */
  locations: string[];
}

/** The drawing on the front of a pack. */
export interface Picture {
  kind:
    | 'bean'
    | 'biscuit'
    | 'bolt'
    | 'bowl'
    | 'bread'
    | 'bubbles'
    | 'cheese'
    | 'chilli'
    | 'chocolate'
    | 'coil'
    | 'cone'
    | 'cup'
    | 'drop'
    | 'fries'
    | 'flower'
    | 'fruit'
    | 'grain'
    | 'heart'
    | 'leaf'
    | 'paw'
    | 'sun';
  colour?: string;
}
