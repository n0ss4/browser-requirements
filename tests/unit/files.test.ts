import { describe, it, expect } from 'vitest';
import { analyze, PathNotFoundError } from '../../src/index.js';
import { FIXTURES } from '../helpers.js';

describe('path validation', () => {
  it('rejects a path that does not exist with PathNotFoundError, naming the path as given', async () => {
    const error = await analyze({ paths: ['incident', 'missing-folder'], root: FIXTURES }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PathNotFoundError);
    expect((error as PathNotFoundError).path).toBe('missing-folder');
    expect((error as Error).message).toBe('path not found: missing-folder');
  });
});
