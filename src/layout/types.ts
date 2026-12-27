/**
 * The shape of data/layout.json. All lengths are in metres.
 *
 * Positions use the floor plan's axes: x runs right, y runs down the plan, and
 * `up` is height above the floor. Three.js calls these x, z and y.
 */
export interface Layout {
  name: string;
  size: Size;
  /** Everywhere the walker may go, including the ground outside. */
  site: Rect;
  spawn: { x: number; y: number };
  types: Record<string, ObjectType>;
  racks: RackDesign;
  zones: Zone[];
  walls: Wall[];
  fittings: Fittings;
  /** Fixed viewpoints for comparing the store with photos, and later for tests. */
  cameras: FixedCamera[];
  /** Arrows on the floor plan, each a list of [x, y] points. */
  goodsFlow: number[][][];
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  depth: number;
}

export interface Size {
  width: number;
  depth: number;
  height: number;
}

export interface Box extends Rect {
  up: number;
  height: number;
}

export interface ObjectType {
  name: string;
  size: Size;
  /**
   * The hollow part of a container, measured from its corner. A side is open
   * where the hollow part reaches the edge of `size`.
   */
  inside?: Box;
  colour: string;
  /** Only for things that people and robots can move. */
  handling?: Handling;
}

/** How something behaves when it is held, pushed or stacked. Weights are in kilograms. */
export interface Handling {
  /** Without anything in it. */
  weight: number;
  /** How well it grips a steel shelf: sideways force to slide it, as a share of its weight. */
  friction: number;
  /** Height of the balance point, as a share of the whole height. */
  balance: number;
  /** The most weight it can carry on top. */
  carries: number;
  fragile: boolean;
  /** Must stay the right way up. */
  upright: boolean;
}

/** An amount of one product, packed together. */
export interface Batch {
  /** The product's ID. */
  product: string;
  count: number;
}

export interface Zone extends Rect {
  id: string;
  name: string;
  height: number;
  colour: string;
  outside?: boolean;
  /** A room with walls all round, rather than part of the main hall. */
  enclosed?: boolean;
  /** A box inside the building, with a ceiling at its own `height`. */
  ownCeiling?: boolean;
  /** Positions are measured from the zone's corner. */
  objects?: PlacedObject[];
  rackRows?: RackRow[];
}

export interface PlacedObject {
  id: string;
  type: string;
  /** The side its front is on, for things that have one, such as racks. */
  facing?: Side;
  x: number;
  y: number;
  up?: number;
  /** Degrees around its middle, anticlockwise from above. At zero its front faces higher y. */
  turn?: number;
  /** Positions are measured from the corner of the container's hollow part. */
  contents?: PlacedObject[];
  /** The products in a carton. */
  holds?: Batch;
  /** For pallets: the names of the places on top, from left to right. */
  bins?: string[];
}

/** What every rack bay has in common. */
export interface RackDesign {
  /** The floor of the building, which starts every location code. */
  floor: string;
  /** Height of the top of each shelf, from the lowest up. */
  shelfHeights: number[];
  /** Names of the places along a shelf, from left to right. */
  bins: string[];
  /** Beams that tie neighbouring rows together, counted in bays from the receiving end. */
  tiesAfterBay: number[];
  /** Bays where every product lies in its own cardboard tray. */
  trays: string[];
  /** Aisles where a paper sign on each bay says what it holds. */
  signs: string[];
  /** Unopened cartons that wait on a shelf, by location code. */
  backstock: Record<string, Batch>;
}

export interface RackRow {
  id: string;
  y: number;
  bays: number;
  /** Bays at the packing end that hold fast-moving items. */
  fastBays: number;
  /** The aisle each side faces, from the top of the plan down. */
  aisles: string[];
}

export interface Wall extends Rect {
  id: string;
  outer?: boolean;
  /** Insulated cold-room panels instead of plaster. */
  finish?: 'panel';
  /** Defaults to the height of the store. */
  height?: number;
  openings?: Opening[];
}

/** A gap in a wall. `from` and `to` are positions on the floor plan. */
export interface Opening {
  id: string;
  kind: 'shutter' | 'frame' | 'door' | 'cold-door' | 'hatch';
  from: number;
  to: number;
  height: number;
  /** For shutters: the side of the wall that is indoors. */
  inside?: Side;
  /** For doors: the side the leaf opens to, and the end it hangs from. */
  leafSide?: Side;
  hinge?: 'from' | 'to';
}

/** A side of a wall: towards lower or higher x (or y) on the floor plan. */
export type Side = 'low' | 'high';

export type Axis = 'x' | 'y';

export interface Fittings {
  beams: Beam[];
  pipes: Pipe[];
  /** How high the tube lights hang. Lower ceilings carry their lights directly. */
  lightHeight: number;
  lights: LightRow[];
  cctv: CctvCamera[];
}

/** A beam under the ceiling, reaching down by `drop`. */
export interface Beam extends Rect {
  id: string;
  drop: number;
}

/** A straight pipe. `at` is its position on the other floor plan axis. */
export interface Pipe {
  id: string;
  along: Axis;
  from: number;
  to: number;
  at: number;
  up: number;
  radius: number;
  colour: string;
}

/** Tube lights in a line. `x` and `y` are the centre of the first one. */
export interface LightRow {
  id: string;
  along: Axis;
  x: number;
  y: number;
  count: number;
  /** Distance between the centres of neighbouring tubes. */
  spacing: number;
}

export interface Position {
  x: number;
  y: number;
  up: number;
}

export interface CctvCamera extends Position {
  id: string;
  lookAt: Position;
}

export interface FixedCamera {
  id: string;
  name: string;
  from: Position;
  to: Position;
  /** How much it sees from top to bottom, in degrees. */
  angle?: number;
}
