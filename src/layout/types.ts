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
  /** Places to look from that only the simulation has, for tests and for comparing it with photos. The store's own cameras are in the fittings. */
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
  /** The type that it turns into when someone opens it, for closed boxes and cartons. */
  opens?: string;
  /** Only for crates that stand in the rim of the one below. */
  stacks?: StackDesign;
  /** Only for crates with holes to hold them by. */
  handles?: HandleDesign;
  colour: string;
  /** Only for rack bays. */
  rack?: RackType;
  /** Only for racks of pigeonholes. */
  pigeonholes?: PigeonholeDesign;
  /** Only for things that people and robots can move. */
  handling?: Handling;
  /** Drawn on the floor plan, although it can be moved. */
  onPlan?: boolean;
  /** Hangs on a wall, with its back against it. */
  hangs?: boolean;
}

/** The foot of a crate is a little narrower than its rim, so a stack can't slide apart. */
export interface StackDesign {
  /** How deep the foot goes into the crate below. */
  into: number;
  /** The space between the foot and the walls around it, on each side. */
  play: number;
}

/** Holes just below the rim, in the middle of both long sides. */
export interface HandleDesign {
  long: number;
  up: number;
  height: number;
  /** Whether the short ends have them too. */
  ends?: boolean;
}

/** What tells one kind of rack bay from another, besides its size. */
export interface RackType {
  /** Height of the top of each shelf, from the lowest up. Multiples of the space between holes apart. */
  shelfHeights: number[];
  /** Has no panels at the back and sides, so air can flow through. */
  open?: boolean;
}

/** A rack of numbered places for packed orders. It is open at the front and at the back. */
export interface PigeonholeDesign {
  columns: number;
  rows: number;
  /** Height of the top of the lowest shelf. */
  foot: number;
  /** How thick the shelves are, and the boards between two columns. */
  shelf: number;
  divider: number;
}

/** How something behaves when it is held, pushed or stacked. Weights are in kilograms. */
export interface Handling {
  /** Without anything in it. */
  weight: number;
  /** What it is made of where it touches other things, which decides how well it grips them. A key into the surfaces in data/measurements.json. */
  surface: string;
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
  /** So cold that ice grows on metal and the air is misty. */
  frosty?: boolean;
  /** Positions are measured from the zone's corner. */
  objects?: PlacedObject[];
  rackRows?: RackRow[];
}

export interface PlacedObject {
  id: string;
  type: string;
  /** The side its front is on, for things that have one, such as racks. */
  facing?: Facing;
  x: number;
  y: number;
  up?: number;
  /** Degrees around its middle, anticlockwise from above. At zero its front faces higher y. */
  turn?: number;
  /** Positions are measured from the corner of the container's hollow part. */
  contents?: PlacedObject[];
  /** The products in a carton. */
  holds?: Batch;
  /** What a crate is packed with, by its name in data/loads.json. */
  fill?: string;
  /** The number of the order that a bag holds, or that a screen shows. */
  order?: string;
  /** For trucks and trolleys: how they are loaded, as a key into the loads or trolleys in data/parcels.json. */
  load?: string;
  /** For pallets: the names of the places on top, from left to right. */
  bins?: string[];
  /** For signs, bins, motorcycles and scooters: what is written on them. */
  sign?: Sign;
}

/** Words on a coloured sign, in English with Hindi below. For motorcycles and scooters: the number plate, and the colour of the paint. */
export interface Sign {
  title: string;
  /** Not on number plates. */
  local?: string;
  colour: string;
}

/** What every rack bay has in common. */
export interface RackDesign {
  /** The floor of the building, which starts every location code. */
  floor: string;
  /** Names of the places along a shelf, from left to right. */
  bins: string[];
  /** Beams that tie neighbouring rows together, counted in bays from the receiving end. */
  tiesAfterBay: number[];
  /** Where products lie in a tray or bin: whole bays or single locations, by the type of tray. */
  trays: Record<string, string[]>;
  /** Aisles where a paper sign on each bay says what it holds. */
  signs: string[];
  /** Aisles where a strip of paper below each location says what it holds. */
  names: string[];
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
  /** The front of the building, covered in grey panels on the side of the street. */
  front?: boolean;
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

/** Where something faces on the floor plan: towards lower or higher y, or to the left (lower x) or right. */
export type Facing = Side | 'left' | 'right';

export type Axis = 'x' | 'y';

export interface Fittings {
  beams: Beam[];
  pipes: Pipe[];
  /** How high the tube lights hang. Lower ceilings carry their lights directly. */
  lightHeight: number;
  lights: LightRow[];
  cctv: CctvCamera[];
  coolers: Cooler[];
  hoses: Hose[];
  markings: Marking[];
  fans: Fan[];
}

/** Tape on the floor, along a line of [x, y] points. */
export interface Marking {
  id: string;
  points: number[][];
  colour: string;
}

/** A ceiling fan, by the middle of its blades. */
export interface Fan extends Position {
  id: string;
  /** From the tip of one blade to the other side. */
  size: number;
}

/** A cooling unit in a cold room: a steel box that hangs from the ceiling, with a row of fans in its front. */
export interface Cooler extends Box {
  id: string;
  facing: Facing;
  fans: number;
  /** Across the guard of each fan. */
  fanSize: number;
}

/** A bendy corrugated hose through a number of points. */
export interface Hose {
  id: string;
  points: Position[];
  radius: number;
  colour: string;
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

/** A turn in any direction, as a quaternion: `x`, `y` and `up` are the axis it turns around. */
export interface Rotation extends Position {
  w: number;
}

export interface CctvCamera extends Position {
  id: string;
  name: string;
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
