import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/** Version from package.json (resolved relative to src/ or dist/). */
export const TOOL_VERSION: string = (require('../package.json') as { version: string }).version;
