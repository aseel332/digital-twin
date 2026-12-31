import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    // Three.js alone is larger than the default 500 kB warning limit.
    chunkSizeWarningLimit: 1000,
  },
  server: {
    // The Python packages of the robot are thousands of files that the store never uses.
    watch: { ignored: ['**/robot/**', '**/exports/**'] },
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    // Some tests run a physics simulation, which takes much longer on a slow or busy machine.
    testTimeout: 30_000,
  },
});
