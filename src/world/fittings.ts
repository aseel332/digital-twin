import {
  BoxGeometry,
  type BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  Group,
  type Material,
  Mesh,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ceilingAbove, curtainStrips, type Strip } from '../layout/building.ts';
import { frontOf } from '../layout/front.ts';
import type { Box, Cooler, Fan, Hose, Layout, Marking, Position } from '../layout/types.ts';
import { seededRandom } from '../random.ts';
import { frosted } from './frost.ts';
import { smudgePattern } from './patterns.ts';
import type { Quality } from './quality.ts';
import { onlyInColdRooms } from './reflections.ts';
import { boxesGeometry, rodGeometry } from './shapes.ts';

const STEEL = '#c3c7c9';
const BLACK = '#17181a';
/** Rings in the guard of a fan, and how far apart the ridges of a hose are. */
const GUARD = { rings: 9, wire: 0.0022, deep: 0.035 } as const;
const RIDGE = 0.008;
/** How far the end of a strip can hang from straight down. */
const SWAY = 0.03;

/** Tape on the floor: how wide and how thick it is. */
const TAPE = { width: 0.05, thick: 0.0012 } as const;

/**
 * The cooling units, strip curtains and hoses of the cold rooms, ceiling fans,
 * and tape on the floor. `mirrors` is whether steel has something to reflect.
 */
export function createFittings(layout: Layout, quality: Quality, mirrors: boolean): Group {
  const group = new Group();
  group.name = 'fittings';
  const add = (name: string, geometry: BufferGeometry, material: Material): void => {
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    group.add(mesh);
  };

  const { coolers, hoses, markings, fans: ceilingFans } = layout.fittings;
  const isFrosty = (cooler: Cooler): boolean =>
    layout.zones.some(({ x, width, frosty }) => frosty && cooler.x > x && cooler.x < x + width);
  for (const [frosty, alike] of Map.groupBy(coolers, isFrosty)) {
    const steel = onlyInColdRooms(new MeshStandardNodeMaterial({ color: STEEL, roughness: 0.4 }));
    if (mirrors) {
      steel.metalness = 0.9;
      steel.roughness = 1;
      steel.roughnessMap = smudgePattern();
    }
    const black = onlyInColdRooms(new MeshStandardNodeMaterial({ color: BLACK, roughness: 0.45 }));
    const icy = frosty && quality.surfaceDetail;
    add('coolers', mergeGeometries(alike.map((cooler) => casing(cooler, ceilingAbove(layout, cooler)))), icy ? frosted(steel, { crust: 0.06, haze: 0.25 }) : steel);
    add('cooler-fans', mergeGeometries(alike.flatMap((cooler) => fans(cooler, quality.smallParts))), icy ? frosted(black, { crust: 0.04, haze: 0.03 }) : black);
    add('cooler-marks', mergeGeometries(alike.flatMap(stickers)), new MeshStandardMaterial({ color: '#c9d32c', roughness: 0.6 }));
  }

  const strips = curtainStrips(layout);
  if (strips.length > 0) {
    const clear = new MeshStandardMaterial({
      ...{ color: '#dfeef2', opacity: 0.2, roughness: 0.14 },
      ...{ transparent: true, depthWrite: false, side: DoubleSide },
    });
    add('strip-curtains', mergeGeometries(strips.map(hanging)), clear);
  }
  for (const hose of hoses) add('hose', hoseGeometry(hose, quality.smallParts), new MeshStandardMaterial({ color: hose.colour, roughness: 0.5 }));

  for (const [colour, alike] of Map.groupBy(markings, (marking) => marking.colour)) {
    add('floor-tape', boxesGeometry(alike.flatMap(tapeAlong)), new MeshStandardMaterial({ color: colour, roughness: 0.6 }));
  }
  if (ceilingFans.length > 0) {
    const brown = new MeshStandardMaterial({ color: '#5b4032', roughness: 0.45 });
    add('ceiling-fans', mergeGeometries(ceilingFans.map((fan) => ceilingFan(fan, ceilingAbove(layout, fan)))), brown);
  }
  return group;
}

/** Straight pieces of tape that overlap at the corners. */
function tapeAlong({ points }: Marking): Box[] {
  const half = TAPE.width / 2;
  return points.slice(1).map(([x, y], i) => {
    const [fromX, fromY] = points[i] as [number, number];
    const [left, top] = [Math.min(fromX, x!) - half, Math.min(fromY, y!) - half];
    // The corners would flicker if both pieces were equally high.
    return { x: left, y: top, up: 0, width: Math.abs(x! - fromX) + TAPE.width, depth: Math.abs(y! - fromY) + TAPE.width, height: TAPE.thick * (1 + (i % 2) / 4) };
  });
}

/** The fan in every Indian room: three blades around a motor, on a rod from the ceiling. */
function ceilingFan({ x, y, up, size }: Fan, ceiling: number): BufferGeometry {
  const [motor, hub] = [{ radius: 0.1, high: 0.11 }, 0.16];
  const long = size / 2 - hub;
  const blades = [0, 1, 2].map((i) => {
    const arm = boxesGeometry([
      { x: 0.07, y: -0.02, up: -0.003, width: hub - 0.03, depth: 0.04, height: 0.006 },
    ]);
    const blade = new BoxGeometry(long, 0.004, 0.13).rotateX(0.17).translate(hub + long / 2, 0, 0);
    return mergeGeometries([arm, blade]).rotateY((i * 2 * Math.PI) / 3 + 0.4);
  });
  return mergeGeometries([
    new CylinderGeometry(motor.radius * 0.8, motor.radius, motor.high, 28),
    new CylinderGeometry(motor.radius * 0.5, motor.radius * 0.8, 0.03, 28).translate(0, motor.high / 2 + 0.015, 0),
    new CylinderGeometry(0.011, 0.011, ceiling - up, 12).translate(0, (ceiling - up) / 2, 0),
    // The cover where the rod meets the ceiling.
    new CylinderGeometry(0.06, 0.035, 0.07, 20).translate(0, ceiling - up - 0.035, 0),
    ...blades,
  ]).translate(x, up, y);
}

/** The box of a cooling unit, with a tray below it for melted ice and rods up to the ceiling. */
function casing(cooler: Cooler, ceiling: number): BufferGeometry {
  const { x, y, up, width, depth, height, facing } = cooler;
  const front = frontOf(cooler, facing);
  const [tray, lip, sheet] = [0.05, 0.012, 0.003];
  const rod = 0.014;
  const boxes: Box[] = [
    { x, y, up: up + tray, width, depth, height: height - tray },
    // Slightly larger than the box, so that drops fall into it.
    { ...front.area(-lip, -lip, front.width + 2 * lip, front.depth + lip), up, height: tray },
    // Folded edges around the front plate.
    ...[up + tray, up + height - 0.02].map((at) => ({ ...front.area(0, -sheet, front.width, sheet), up: at, height: 0.02 })),
    ...[0, front.width - 0.02].map((at) => ({ ...front.area(at, -sheet, 0.02, sheet), up: up + tray + 0.02, height: height - tray - 0.04 })),
    ...[0.08, front.width - 0.08 - rod].flatMap((left) =>
      [0.05, front.depth - 0.05].map((back) => ({ ...front.area(left, back, rod, rod), up: up + height, height: Math.max(ceiling - up - height, 0.001) })),
    ),
  ];
  return boxesGeometry(boxes);
}

/** The middle of each fan on the front plate. */
function fanMiddles(cooler: Cooler): Position[] {
  const { up, height, facing, fans } = cooler;
  const front = frontOf(cooler, facing);
  return Array.from({ length: fans }, (_, i) => ({ ...front.at(((i + 0.5) * front.width) / fans, 0), up: up + 0.05 + (height - 0.05) / 2 }));
}

/** Black fans behind wire guards, each with its motor in the middle. */
function fans(cooler: Cooler, detailed: boolean): BufferGeometry[] {
  const { fanSize, facing } = cooler;
  const radius = fanSize / 2;
  const wire = GUARD.wire;
  /** How far the guard bulges out at a distance from its middle. */
  const bulge = (from: number): number => GUARD.deep * (1 - (from / radius) ** 4) + 0.012;
  const ring = (at: number, thick: number, out: number): BufferGeometry => new TorusGeometry(at, thick, detailed ? 5 : 3, detailed ? 48 : 20).translate(0, 0, out);
  const rings = detailed ? GUARD.rings : 3;
  const hub = 0.13 * Math.min(1, fanSize / 0.45);

  const spokes = [1, 3, 5, 7].map((eighth) => {
    const angle = (eighth * Math.PI) / 4;
    const [x, up] = [Math.cos(angle), Math.sin(angle)];
    return rodGeometry({ x: x * hub * 0.5, up: up * hub * 0.5, y: bulge(0) }, { x: x * radius * 1.06, up: up * radius * 1.06, y: 0.012 }, wire * 2);
  });
  const parts = [
    // The dark opening that the blades turn in.
    new CylinderGeometry(radius * 0.95, radius * 0.95, 0.004, 40).rotateX(Math.PI / 2).translate(0, 0, 0.002),
    ring(radius * 0.97, 0.009, 0.008),
    ...Array.from({ length: rings }, (_, i) => {
      const from = hub * 0.6 + ((radius * 0.95 - hub * 0.6) * (i + 0.5)) / rings;
      return ring(from, wire, bulge(from));
    }),
    ...spokes,
    boxesGeometry([{ x: -hub / 2, y: 0.004, up: -hub / 2, width: hub, depth: bulge(0) + 0.022, height: hub }]),
  ].map(plain);
  const { turn } = frontOf(cooler, facing);
  return fanMiddles(cooler).map((middle) => mergeGeometries(parts).rotateY(turn).translate(middle.x, middle.up, middle.y));
}

/** The round sticker in the middle of each motor, which shows which way the fan turns. */
function stickers(cooler: Cooler): BufferGeometry[] {
  const { turn } = frontOf(cooler, cooler.facing);
  const out = GUARD.deep + 0.012 + 0.0265;
  return fanMiddles(cooler).map(({ x, y, up }) =>
    new CylinderGeometry(0.014, 0.014, 0.001, 20).rotateX(Math.PI / 2).translate(0, 0, out).rotateY(turn).translate(x, up, y),
  );
}

/** Only positions, directions and texture places, so that any shapes can be joined. */
function plain(geometry: BufferGeometry): BufferGeometry {
  return geometry.index ? geometry.toNonIndexed() : geometry;
}

/** A strip of clear plastic that never hangs quite straight. */
function hanging({ id, x, y, up, width, depth, height, along }: Strip): BufferGeometry {
  const random = seededRandom(id);
  const [sway, twist] = [(random() - 0.5) * 2 * SWAY, (random() - 0.5) * SWAY];
  const long = Math.max(width, depth);
  const strip = new PlaneGeometry(long, height, 4, 10).translate(0, -height / 2, 0);
  const { position } = strip.attributes;
  for (let i = 0; i < position!.count; i++) {
    const [across, down] = [(2 * position!.getX(i)) / long, -position!.getY(i) / height];
    // Rolled up in its box for a long time, so its edges still curl.
    position!.setZ(i, down ** 1.5 * (sway + twist * across) + 0.006 * across ** 2);
  }
  strip.computeVertexNormals();
  return strip.rotateY(along === 'x' ? 0 : Math.PI / 2).translate(x + width / 2, up + height, y + depth / 2);
}

/** A corrugated hose. Without `detailed` it is smooth. */
function hoseGeometry({ points, radius }: Hose, detailed: boolean): BufferGeometry {
  const line = new CatmullRomCurve3(points.map(({ x, y, up }) => new Vector3(x, up, y)));
  const long = line.getLength();
  const steps = detailed ? Math.round((long / RIDGE) * 2) : 60;
  const tube = new TubeGeometry(line, steps, radius, detailed ? 9 : 5);
  if (!detailed) return tube;
  const { position, normal } = tube.attributes;
  const around = 10;
  for (let i = 0; i < position!.count; i++) {
    const out = Math.floor(i / around) % 2 === 0 ? 0 : radius * 0.16;
    position!.setXYZ(i, position!.getX(i) + normal!.getX(i) * out, position!.getY(i) + normal!.getY(i) * out, position!.getZ(i) + normal!.getZ(i) * out);
  }
  tube.computeVertexNormals();
  return tube;
}
