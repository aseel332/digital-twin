import { describe, expect, it } from 'vitest';
import { chooseQuality, isSoftware, lowerThan, QUALITY_LEVELS } from '../../src/world/quality.ts';

const SWIFTSHADER = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)';
const APPLE = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Pro, Unspecified Version)';

describe('chooseQuality', () => {
  it('starts on high with a graphics card, and on low without one', () => {
    expect(chooseQuality(null, APPLE).name).toBe('high');
    expect(chooseQuality(null, '').name).toBe('high');
    expect(chooseQuality(null, SWIFTSHADER).name).toBe('low');
  });

  it('leaves out the best models of vegetables for slower computers', () => {
    expect(['high', 'medium', 'low'].map((name) => chooseQuality(name, APPLE).produceLevels)).toEqual([[0, 1, 2], [1, 2], [2]]);
  });

  it('follows the address when it names a level', () => {
    expect(chooseQuality('medium', SWIFTSHADER).name).toBe('medium');
    expect(chooseQuality('low', APPLE).name).toBe('low');
  });

  it('ignores a level that does not exist', () => {
    expect(chooseQuality('ultra', APPLE).name).toBe('high');
  });
});

describe('lowerThan', () => {
  it('goes down one level at a time, until there is none left', () => {
    const levels = QUALITY_LEVELS.map((name) => chooseQuality(name, APPLE));
    expect(levels.map((level) => lowerThan(level)?.name)).toEqual(['medium', 'low', undefined]);
  });
});

describe('isSoftware', () => {
  it.each([SWIFTSHADER, 'llvmpipe (LLVM 19.1.7, 256 bits)', 'Microsoft Basic Render Driver', 'Apple Software Renderer'])(
    'recognises %s',
    (name) => expect(isSoftware(name)).toBe(true),
  );

  it.each([APPLE, 'NVIDIA GeForce RTX 5070/PCIe/SSE2', 'Mesa Intel(R) UHD Graphics 620 (KBL GT2)'])(
    'does not mistake %s',
    (name) => expect(isSoftware(name)).toBe(false),
  );
});
