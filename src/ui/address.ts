/** What the page address asks for, such as ?scene=truck or ?camera=corridor. */
export interface Address {
  scene: string;
  /** A fixed camera to look through instead of walking. */
  camera: string | null;
  /** Whether to be shown around instead of walking. */
  tour: boolean;
  quality: string | null;
  /** Shows the building without anything in it. */
  empty: boolean;
  /** Decides how the shelves and the truck are filled. Each number gives a different store. */
  seed: number;
  /** How the truck is loaded, if not as usual. */
  load: string | null;
}

export function readAddress(search: string): Address {
  const params = new URLSearchParams(search);
  return {
    scene: params.get('scene') ?? 'store',
    camera: params.get('camera'),
    tour: params.has('tour'),
    quality: params.get('quality'),
    empty: params.has('empty'),
    // Numbers below one would leave nothing to choose from.
    seed: Math.max(1, Number.parseInt(params.get('seed') ?? '', 10) || 1),
    load: params.get('load'),
  };
}

/** Changes one part of an address and keeps its settings. */
export function withChoice(search: string, name: 'scene' | 'camera' | 'tour' | 'load' | 'quality', value: string): string {
  const params = new URLSearchParams(search);
  // Cameras and the tour belong to the whole store, so these choices replace each other.
  if (name !== 'load' && name !== 'quality') for (const other of ['scene', 'camera', 'tour']) params.delete(other);
  params.delete(name);
  if (value) params.set(name, value);
  return params.toString();
}
