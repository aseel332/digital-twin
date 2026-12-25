import type { Spacing } from '../layout/light-volumes.ts';

export interface Quality {
  name: 'high' | 'medium' | 'low';
  /** The most screen pixels drawn per page pixel, in each direction. */
  pixelRatio: number;
  contactShadows: boolean;
  /** Bumps and shine on surfaces, not just their colour. */
  surfaceDetail: boolean;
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
    textureSharpness: 8,
    light: { spacing: { site: 2, hall: 1, rooms: 0.6 }, pictureSize: 32, bounces: 4 },
  },
  {
    name: 'medium',
    pixelRatio: 1,
    contactShadows: false,
    surfaceDetail: true,
    textureSharpness: 4,
    light: { spacing: { site: 4, hall: 2, rooms: 1.5 }, pictureSize: 16, bounces: 2 },
  },
  { name: 'low', pixelRatio: 1, contactShadows: false, surfaceDetail: false, textureSharpness: 1 },
];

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
