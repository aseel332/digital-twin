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
  zones: Zone[];
  walls: Wall[];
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
}

export interface Zone extends Rect {
  id: string;
  name: string;
  height: number;
  colour: string;
  outside?: boolean;
  /** Positions are measured from the zone's corner. */
  objects?: PlacedObject[];
  rackRows?: RackRow[];
}

export interface PlacedObject {
  id: string;
  type: string;
  x: number;
  y: number;
  up?: number;
  /** Positions are measured from the corner of the container's hollow part. */
  contents?: PlacedObject[];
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
  openings?: Opening[];
}

/** A gap in a wall. `from` and `to` are positions on the floor plan. */
export interface Opening {
  id: string;
  from: number;
  to: number;
  height: number;
}
