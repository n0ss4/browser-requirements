// For the manual checks in specs/002-bundler-integrations/quickstart.md (run `pnpm build` first). Tests
// build this fixture with `configFile: false`, so they never read this file.
import { defineConfig } from 'vite';
import browserRequirements from '../../../../dist/integrations/vite.js';

export default defineConfig({
  build: { rollupOptions: { input: 'src/main.js' } },
  plugins: [browserRequirements(process.env.BR_TARGETS ? { check: process.env.BR_TARGETS } : {})],
});
