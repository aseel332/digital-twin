import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    // Three.js alone is larger than the default 500 kB warning limit.
    chunkSizeWarningLimit: 1000,
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
  },
});
