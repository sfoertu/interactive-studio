import { defineConfig } from 'vitest/config';

// Unit tests run in plain Node (no DOM package): pure timeline / store / effect logic only.
// Browser behaviour is covered by the dependency-free smoke test (scripts/smoke.mjs).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
  },
});
