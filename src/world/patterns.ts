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
  const nearest = patches(14, random, () => 233 + random() * 22);
  const texture = pattern(256, 256, (u, v) => nearest(u, v)[0].value);
  texture.colorSpace = SRGBColorSpace;
  return texture;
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
