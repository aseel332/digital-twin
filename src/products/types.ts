import type { Size } from '../layout/types.ts';

/** The shape of data/products.json. Lengths are in metres and weights in kilograms. */
export interface ProductList {
  packs: Record<string, Pack>;
  products: Product[];
}

/** What all products in the same kind of packaging have in common. */
export interface Pack {
  name: string;
  shape: 'box' | 'bottle' | 'can' | 'jar' | 'tub' | 'packet';
  /** How well it grips a steel shelf: sideways force to slide it, as a share of its weight. */
  friction: number;
  /** Height of the balance point, as a share of the whole height. */
  balance: number;
  /** The most weight it can carry on top. */
  carries: number;
  fragile: boolean;
  /** Must stay the right way up. */
  upright: boolean;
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
  /** Standing up, with the front facing the customer. */
  size: Size;
  /** With packaging. */
  weight: number;
  /** What is inside, as printed on the pack. */
  net: string;
  /** In rupees. */
  price: number;
  /** Food carries the green vegetarian mark. */
  food: boolean;
  /** The zone where it is stored. */
  zone: string;
  colours: {
    main: string;
    accent: string;
    /** The bottle or jar itself, with whatever shows through it. In packets, what shows through a window. */
    body?: string;
    cap?: string;
  };
  picture: Picture;
  /** The shelf locations that hold it. */
  locations: string[];
}

/** The drawing on the front of a pack. */
export interface Picture {
  kind:
    | 'bean'
    | 'biscuit'
    | 'bowl'
    | 'bubbles'
    | 'chilli'
    | 'coil'
    | 'cup'
    | 'drop'
    | 'flower'
    | 'fruit'
    | 'grain'
    | 'leaf'
    | 'sun';
  colour?: string;
}
