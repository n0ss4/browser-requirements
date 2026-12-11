import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['**/node_modules/**', 'tests/frameworks/**'],
    globalSetup: ['tests/global-setup.ts'],
    environment: 'node',
    passWithNoTests: true,
    // Integration tests run real bundlers; on slow CI runners (Windows) a build can take more than the
    // default 5 s, and a timed-out build then breaks the next test in the same folder.
    testTimeout: 30_000,
  },
});
