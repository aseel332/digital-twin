import type { SettledItem } from './types.ts';

/** Each item is saved as one short list of numbers, because there are thousands. */
export function writeItem({ index, look, place, rotation, on }: SettledItem): number[] {
  const rounded = (value: number, digits: number): number => Number(value.toFixed(digits)) || 0;
  return [
    index,
    rounded(look, 3),
    ...[place.x, place.y, place.up, rotation.x, rotation.y, rotation.up, rotation.w].map((value) => rounded(value, 4)),
    ...on,
  ];
}

export function readItem(numbers: number[]): SettledItem {
  const [index, look, x, y, up, turnX, turnY, turnUp, w, ...on] = numbers as [number, number, number, number, number, number, number, number, number, ...number[]];
  // Rounding makes it a little longer or shorter than one.
  const length = Math.hypot(turnX, turnY, turnUp, w);
  return {
    ...{ index, look, on },
    place: { x, y, up },
    rotation: { x: turnX / length, y: turnY / length, up: turnUp / length, w: w / length },
  };
}
