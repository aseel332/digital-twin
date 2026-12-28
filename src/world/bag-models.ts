import { type BufferGeometry, PlaneGeometry } from 'three/webgpu';
import type { Position, Size } from '../layout/types.ts';
import { BAG_PRINT, ORDER_LABEL } from '../products/bag-art.ts';
import type { Panel } from '../products/print-layout.ts';
import { seededRandom } from '../random.ts';
import { fitted, joined, onPanel, printedBox } from './model-parts.ts';

// Paper bags: open and empty, packed and folded shut, and lying flat in a stack.
// Every model stands in the middle of the floor with its front towards higher y.

/** The part of a closed bag where the front and the back come together, and the flap that is folded over at the top. */
const SHOULDER = 0.66;
const FLAP = { height: 0.045, thick: 0.007 } as const;
/** How far the paper bulges and wrinkles, in metres. */
const SOFT = { bulge: 0.011, wrinkle: 0.0035 } as const;
/** Middle of the order's sticker: to the right of the middle of the bag, and above the floor. Low enough for every bag. */
const STICKER = { right: 0.08, up: 0.056 } as const;

/** Folds that run in all directions. They depend only on the place, so that the sides stay joined. */
function wrinkle({ x, y, up }: Position): number {
  const ridge = (value: number): number => 1 - 2 * Math.abs(Math.sin(value));
  return (ridge(x * 19 + up * 23 + y * 7) + ridge(x * 31 - up * 17 + 1.3) * 0.7 + ridge(up * 41 + y * 29 + x * 5) * 0.5) / 2.2;
}

/** One side of a bag: a sheet with a print, bent into its place. `across` and `up` run from 0 to 1. */
function sheet(panel: Panel, steps: [across: number, up: number], place: (across: number, up: number) => Position, print = (across: number, up: number): [number, number] => [across, up]): BufferGeometry {
  const model = new PlaneGeometry(1, 1, ...steps);
  const { position, uv } = model.attributes;
  for (let i = 0; i < position!.count; i++) {
    const [across, up] = [position!.getX(i) + 0.5, position!.getY(i) + 0.5];
    const at = place(across, up);
    position!.setXYZ(i, at.x, at.up, at.y);
    const [right, high] = print(across, up);
    uv!.setXY(i, ...onPanel(panel, right, 1 - high));
  }
  model.computeVertexNormals();
  return model;
}

/** A full bag with its top folded over twice. The sticker with the order is on its front. */
export function closedBag(size: Size, detailed: boolean): BufferGeometry {
  const { width, depth, height } = size;
  const ridge = height - FLAP.height;
  const steps = (across: number): [number, number] => (detailed ? [across, 18] : [2, 4]);
  /** How deep the bag is at a height, as a share of its depth. */
  const deep = (up: number): number => {
    const share = Math.min(1, Math.max(0, up / ridge - SHOULDER) / (1 - SHOULDER));
    return 1 - share ** 1.4 * (1 - FLAP.thick / depth);
  };
  const plump = (up: number): number => Math.sin(Math.min(1, up / (ridge * 0.9)) * Math.PI) ** 0.7;
  /** A place on the front or the back. `side` is 1 for the front and -1 for the back. */
  const wide = (side: 1 | -1, lift = 0) => (across: number, high: number): Position => {
    const [x, up] = [(across - 0.5) * width * side, high * ridge];
    const flat = { x, y: (side * depth) / 2, up };
    const out = SOFT.bulge * plump(up) * (1 - (2 * across - 1) ** 2) + SOFT.wrinkle * wrinkle(flat) * Math.min(1, up / 0.02);
    return { x, y: side * ((depth / 2) * deep(up) + out * deep(up) + lift), up };
  };
  const narrow = (side: 1 | -1) => (across: number, high: number): Position => {
    const up = high * ridge;
    const y = (0.5 - across) * depth * side;
    const flat = { x: (side * width) / 2, y, up };
    const middle = 1 - (2 * across - 1) ** 2;
    // The gusset folds inwards where the front and the back come together.
    const tucked = (1 - deep(up)) * 0.055 * middle;
    const out = (SOFT.bulge * 0.7 * plump(up) * middle + SOFT.wrinkle * wrinkle(flat) * middle) * deep(up);
    return { x: side * (width / 2 + out - tucked), y: y * deep(up), up };
  };
  // Prints are to scale: the lower part of the whole bag shows, and the rest is folded away.
  const shown = ridge / 0.432;
  const lower = (across: number, up: number): [number, number] => [across, up * shown];
  const label = (across: number, high: number): Position => wide(1, 0.0008)(0.5 + (STICKER.right + (across - 0.5) * ORDER_LABEL.width) / width, (STICKER.up + (high - 0.5) * ORDER_LABEL.height) / ridge);
  const flap = (width: number, y: number, up: number, tip: number): BufferGeometry =>
    printedBox({ width, depth: FLAP.thick / 2, height: FLAP.height }, {}, BAG_PRINT.plain).rotateX(tip).translate(0, up, y);
  return fitted(joined([
    sheet(BAG_PRINT.face, steps(14), wide(1), lower),
    sheet(BAG_PRINT.face, steps(14), wide(-1), lower),
    sheet(BAG_PRINT.side, steps(8), narrow(1), lower),
    sheet(BAG_PRINT.side, steps(8), narrow(-1), lower),
    printedBox({ width: width - 0.004, depth: depth - 0.004, height: 0.001 }, {}, BAG_PRINT.plain).translate(0, 0.001, 0),
    sheet(BAG_PRINT.label, detailed ? [6, 5] : [1, 1], label),
    // The top is rolled towards the front, and pressed flat.
    flap(width, 0, ridge + FLAP.height / 2, 0),
    flap(width * 0.996, FLAP.thick * 0.75, ridge + FLAP.height * 0.42, 0.06),
  ]), size);
}

/** An empty bag, standing open. Its paper is only as thick as its layout says, so that goods fit in. */
export function openBag(size: Size, detailed: boolean): BufferGeometry {
  const { width, depth, height } = size;
  const loose = 0.0016;
  const steps: [number, number] = detailed ? [8, 10] : [1, 1];
  const bent = (flat: Position): number => loose * (flat.up / height) * wrinkle(flat);
  const wide = (side: 1 | -1) => (across: number, high: number): Position => {
    const flat = { x: (across - 0.5) * width * side, y: (side * depth) / 2, up: high * height };
    return { ...flat, y: flat.y + side * bent(flat) };
  };
  const narrow = (side: 1 | -1) => (across: number, high: number): Position => {
    const flat = { x: (side * width) / 2, y: (0.5 - across) * depth * side, up: high * height };
    return { ...flat, x: flat.x + side * bent(flat) };
  };
  return fitted(joined([
    sheet(BAG_PRINT.face, steps, wide(1)),
    sheet(BAG_PRINT.face, steps, wide(-1)),
    sheet(BAG_PRINT.side, steps, narrow(1)),
    sheet(BAG_PRINT.side, steps, narrow(-1)),
    printedBox({ width: width - 0.002, depth: depth - 0.002, height: 0.001 }, {}, BAG_PRINT.plain).translate(0, 0.0005, 0),
  ]), size);
}

/** New bags, folded flat and stacked. The bottoms of the bags are at the front. */
export function flatBags(size: Size, detailed: boolean): BufferGeometry {
  const { width, depth, height } = size;
  const random = seededRandom('flat bags');
  const layers = detailed ? 14 : 3;
  const thick = height / layers;
  return fitted(joined(Array.from({ length: layers }, (_, i) => {
    const slip = (): number => (random() - 0.5) * 0.008;
    return printedBox({ width: width - 0.006, depth: depth - 0.006, height: thick * 0.93 }, { top: BAG_PRINT.face }, BAG_PRINT.plain)
      .rotateY(slip())
      .translate(slip(), (i + 0.5) * thick, slip());
  })), size);
}
