/** What the page address asks for, such as ?scene=truck or ?camera=corridor. */
export interface Address {
  scene: string;
  /** A fixed camera to look through instead of walking. */
  camera: string | null;
  quality: string | null;
  /** Shows the building without anything in it. */
  empty: boolean;
  /** Decides how the shelves are filled. Each number gives a different store. */
  seed: number;
}

export function readAddress(search: string): Address {
  const params = new URLSearchParams(search);
  return {
    scene: params.get('scene') ?? 'store',
    camera: params.get('camera'),
    quality: params.get('quality'),
    empty: params.has('empty'),
    seed: Number.parseInt(params.get('seed') ?? '', 10) || 1,
  };
}

/** Changes one part of an address and keeps its settings. */
export function withChoice(search: string, name: 'scene' | 'camera', value: string): string {
  const params = new URLSearchParams(search);
  // A camera belongs to the whole store, so the two choices replace each other.
  params.delete('scene');
  params.delete('camera');
  if (value) params.set(name, value);
  return params.toString();
}
