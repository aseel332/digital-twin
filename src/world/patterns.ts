import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three/webgpu';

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
  const size = 256;
  const cells = 14;
  const random = seededRandom(7);
  const crystals = Array.from({ length: cells * cells }, (_, i) => ({
    x: (i % cells) + random(),
    y: Math.floor(i / cells) + random(),
    shade: 233 + random() * 22,
  }));
  const texture = pattern(size, size, (u, v) => {
    const [x, y] = [u * cells, v * cells];
    let nearest = Infinity;
    let shade = 0;
    for (const crystal of crystals) {
      // Distances wrap around, so the pattern repeats without a seam.
      const dx = Math.abs(crystal.x - x);
      const dy = Math.abs(crystal.y - y);
      const distance = Math.hypot(Math.min(dx, cells - dx), Math.min(dy, cells - dy));
      if (distance < nearest) [nearest, shade] = [distance, crystal.shade];
    }
    return shade;
  });
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function pattern(width: number, height: number, shade: (u: number, v: number) => number): DataTexture {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data.fill(Math.round(shade((x + 0.5) / width, (y + 0.5) / height)), (y * width + x) * 4, (y * width + x) * 4 + 4);
    }
  }
  const texture = new DataTexture(data, width, height);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Gives the same numbers every time, unlike Math.random. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}
