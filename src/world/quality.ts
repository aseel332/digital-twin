import type { Spacing } from '../layout/light-volumes.ts';

export interface Quality {
  name: 'high' | 'medium' | 'low';
  /** The most screen pixels drawn per page pixel, in each direction. */
  pixelRatio: number;
  contactShadows: boolean;
  /** Bumps and shine on surfaces, not just their colour. */
  surfaceDetail: boolean;
  /** Bolts and round corners, which only show up close. */
  smallParts: boolean;
  /** Size of the print on each product, in pixels. */
  printSize: number;
  /** How many flat sides make up a round pack, up close and further away. */
  roundSides: readonly number[];
  /** Packets keep one in this many rows and columns of their points, up close and further away. */
  packetSteps: readonly (1 | 2 | 4)[];
  /** Which models of fruit and vegetables to use, up close and further away. 0 is the best and 2 the simplest. */
  produceLevels: readonly (0 | 1 | 2)[];
  textureSharpness: number;
  /** How to measure the light from the tubes. Without it, the light is even everywhere. */
  light?: LightQuality;
}

export interface LightQuality {
  spacing: Spacing;
  /** Size of the small pictures used to measure the light at each point. */
  pictureSize: number;
  /** How many times light is followed from surface to surface. */
  bounces: number;
}

const LEVELS: readonly Quality[] = [
  {
    name: 'high',
    pixelRatio: 2,
    contactShadows: true,
    surfaceDetail: true,
    smallParts: true,
    printSize: 512,
    roundSides: [32, 14, 8],
    packetSteps: [1, 2, 4],
    produceLevels: [0, 1, 2],
    textureSharpness: 8,
    light: { spacing: { racks: 1.2, site: 2, hall: 1, rooms: 0.6 }, pictureSize: 32, bounces: 4 },
  },
  {
    name: 'medium',
    pixelRatio: 1,
    contactShadows: false,
    surfaceDetail: true,
    smallParts: true,
    printSize: 256,
    roundSides: [20, 10, 6],
    packetSteps: [2, 4],
    produceLevels: [1, 2],
    textureSharpness: 4,
    light: { spacing: { racks: 2.4, site: 4, hall: 2, rooms: 1.5 }, pictureSize: 16, bounces: 2 },
  },
  // Without a graphics card, the number of pixels and corners decides the speed.
  {
    name: 'low',
    pixelRatio: 0.5,
    contactShadows: false,
    surfaceDetail: false,
    smallParts: false,
    printSize: 128,
    roundSides: [10, 6],
    packetSteps: [4],
    produceLevels: [2],
    textureSharpness: 1,
  },
];

/** From the best to the quickest. */
export const QUALITY_LEVELS = LEVELS.map(({ name }) => name);

/**
 * `wanted` comes from the page address. Without it, computers that draw without
 * a graphics card start on low, and all others on high.
 */
export function chooseQuality(wanted: string | null, graphicsCard: string): Quality {
  const automatic = isSoftware(graphicsCard) ? 'low' : 'high';
  const find = (name: string | null) => LEVELS.find((level) => level.name === name);
  return find(wanted) ?? find(automatic)!;
}

/** Whether a graphics card's name is really a program that imitates one. */
export function isSoftware(graphicsCard: string): boolean {
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(graphicsCard);
}

/** The next level down, if there is one. */
export function lowerThan({ name }: Quality): Quality | undefined {
  return LEVELS[LEVELS.findIndex((level) => level.name === name) + 1];
}
