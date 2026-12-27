import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three/webgpu';
import { seededRandom } from '../random.ts';

// Small repeating textures, worked out here instead of loaded as photos.

/** One hole of a slotted post, as wide as the post and as tall as the gap between holes. */
export function holePattern(width: number, height: number): DataTexture {
  const pixels = { x: 96, y: 64 };
  // Leaf-shaped: two opposite corners are round and the other two are pointed.
  const hole = { halfWidth: 0.0048, halfHeight: 0.0072, round: 0.0046, pointed: 0.0008 };
  return pattern(pixels.x, pixels.y, (u, v) => {
    const x = (u - 0.5) * width;
    const y = (v - 0.5) * height;
    const corner = x * y > 0 ? hole.round : hole.pointed;
    const dx = Math.abs(x) - hole.halfWidth + corner;
    const dy = Math.abs(y) - hole.halfHeight + corner;
    const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - corner;
    // A soft edge one pixel wide, so the outline is smooth up close.
    const alpha = Math.min(Math.max(0.5 + outside / (width / pixels.x), 0), 1);
    return alpha * 255;
  });
}

/** The crystal patches on galvanised steel. */
export function steelPattern(): DataTexture {
  const random = seededRandom(7);
  const nearest = patches(14, random, () => 239 + random() * 16);
  const texture = pattern(256, 256, (u, v) => nearest(u, v)[0].value);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** One shallow rib that runs upwards, as a normal map: flat, with a narrow slope on each side of a groove. */
export function ribPattern(): DataTexture {
  const across = 128;
  const pixels = new Uint8Array(across * 4);
  for (let x = 0; x < across; x++) {
    const place = (x + 0.5) / across;
    // The groove is in the middle. Its sides lean towards each other.
    const side = place - 0.5;
    const steep = Math.exp(-(((Math.abs(side) - 0.045) / 0.02) ** 2)) * 0.5;
    const lean = side < 0 ? steep : -steep;
    const length = Math.hypot(lean, 1);
    pixels.set([(lean / length) * 0.5 + 0.5, 0.5, 0.5 / length + 0.5, 1].map((value) => Math.round(value * 255)), x * 4);
  }
  return repeating(new DataTexture(pixels, across, 1));
}

/** Soft, cloudy smudges, for how dull a surface is in each place: from 0.14 to 0.5. */
export function smudgePattern(): DataTexture {
  const random = seededRandom(23);
  // Clouds of three sizes on top of each other, each half as strong as the last.
  const clouds = [4, 9, 21].map((across) => ({
    across,
    values: Array.from({ length: across * across }, random),
  }));
  const smooth = (t: number): number => t * t * (3 - 2 * t);
  return pattern(256, 256, (u, v) => {
    const shares = clouds.map(({ across, values }, index) => {
      const [x, y] = [u * across, v * across];
      const at = (i: number, j: number): number => values[((Math.floor(y) + j) % across) * across + ((Math.floor(x) + i) % across)]!;
      const [right, down] = [smooth(x % 1), smooth(y % 1)];
      const top = at(0, 0) * (1 - right) + at(1, 0) * right;
      const bottom = at(0, 1) * (1 - right) + at(1, 1) * right;
      return (top * (1 - down) + bottom * down) / 2 ** index;
    });
    return 255 * (0.14 + 0.36 * (shares.reduce((sum, share) => sum + share) / 1.75));
  });
}

/**
 * Crumpled plastic film, as a normal map: small flat patches that each lean
 * their own way, with rounded creases in between.
 */
export function crumplePattern(): DataTexture {
  const random = seededRandom(11);
  const lean = (): number => (random() - 0.5) * 2;
  const nearest = patches(9, random, () => [lean(), lean()] as const);
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const [first, second] = nearest(((i % size) + 0.5) / size, (Math.floor(i / size) + 0.5) / size);
    // Halfway between two patches, the crease leans both ways equally.
    const share = 0.5 + 0.5 * Math.min((second.distance - first.distance) / 0.25, 1);
    const [x, y] = [0, 1].map((axis) => first.value[axis]! * share + second.value[axis]! * (1 - share));
    const length = Math.hypot(x!, y!, 1);
    pixels.set([x!, y!, 1].map((value) => Math.round(((value / length) * 0.5 + 0.5) * 255)), i * 4);
    pixels[i * 4 + 3] = 255;
  }
  return repeating(new DataTexture(pixels, size, size));
}

interface Patch<T> {
  distance: number;
  value: T;
}

/** Divides a repeating square into irregular patches. Returns the two nearest to any place in it. */
function patches<T>(across: number, random: () => number, value: () => T): (u: number, v: number) => [Patch<T>, Patch<T>] {
  const middles = Array.from({ length: across * across }, (_, i) => ({
    x: (i % across) + random(),
    y: Math.floor(i / across) + random(),
    value: value(),
  }));
  return (u, v) => {
    let [first, second] = [Infinity, Infinity].map((distance): Patch<T> => ({ distance, value: middles[0]!.value })) as [Patch<T>, Patch<T>];
    for (const middle of middles) {
      // Distances wrap around, so the pattern repeats without a seam.
      const dx = Math.abs(middle.x - u * across);
      const dy = Math.abs(middle.y - v * across);
      const distance = Math.hypot(Math.min(dx, across - dx), Math.min(dy, across - dy));
      if (distance < first.distance) [first, second] = [{ distance, value: middle.value }, first];
      else if (distance < second.distance) second = { distance, value: middle.value };
    }
    return [first, second];
  };
}

function pattern(width: number, height: number, shade: (u: number, v: number) => number): DataTexture {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data.fill(Math.round(shade((x + 0.5) / width, (y + 0.5) / height)), (y * width + x) * 4, (y * width + x) * 4 + 4);
    }
  }
  return repeating(new DataTexture(data, width, height));
}

function repeating(texture: DataTexture): DataTexture {
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
