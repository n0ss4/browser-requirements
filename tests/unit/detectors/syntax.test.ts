import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { FIXTURES, ids, scanFixture } from '../../helpers.js';

const EXPECTED: Record<string, string> = {
  'optional-chaining.js': 'javascript.operators.optional_chaining',
  'nullish-coalescing.js': 'javascript.operators.nullish_coalescing',
  'logical-and-assignment.js': 'javascript.operators.logical_and_assignment',
  'logical-or-assignment.js': 'javascript.operators.logical_or_assignment',
  'nullish-coalescing-assignment.js': 'javascript.operators.nullish_coalescing_assignment',
  'public-class-fields.js': 'javascript.classes.public_class_fields',
  'private-class-fields.js': 'javascript.classes.private_class_fields',
  'private-class-methods.js': 'javascript.classes.private_class_methods',
  'static-class-fields.js': 'javascript.classes.static.class_fields',
  'static-initialization-blocks.js': 'javascript.classes.static.initialization_blocks',
  'private-in.js': 'javascript.classes.private_class_fields_in',
  'top-level-await.mjs': 'javascript.operators.await.top_level',
  'numeric-separators.js': 'javascript.grammar.numeric_separators',
  'bigint-literal.js': 'javascript.builtins.BigInt',
  'regexp-flag-d.js': 'javascript.builtins.RegExp.hasIndices',
  'regexp-flag-s.js': 'javascript.builtins.RegExp.dotAll',
  'regexp-flag-v.js': 'javascript.builtins.RegExp.unicodeSets',
  'hashbang.js': 'javascript.grammar.hashbang_comments',
  'import-attributes.mjs': 'javascript.statements.import.import_attributes',
  'async-function.js': 'javascript.statements.async_function',
  'async-generator.js': 'javascript.statements.async_generator_function',
  'optional-catch-binding.js': 'javascript.statements.try_catch.optional_catch_binding',
  'exponentiation.js': 'javascript.operators.exponentiation',
  'object-spread.js': 'javascript.operators.spread.spread_in_object_literals',
  'import-meta.mjs': 'javascript.operators.import_meta',
  'using.js': 'javascript.statements.using',
};

describe('syntax detector (research R8)', () => {
  it('has an expectation for every syntax fixture', () => {
    expect(fs.readdirSync(path.join(FIXTURES, 'syntax')).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  for (const [file, feature] of Object.entries(EXPECTED)) {
    it(`${file} → ${feature}`, () => {
      const found = scanFixture(`syntax/${file}`).filter((f) => f.feature.startsWith('javascript.') && !f.feature.startsWith('javascript.builtins.Promise'));
      expect(ids(found)).toContain(feature);
      expect(found.find((f) => f.feature === feature)?.confidence).toBe('certain');
    });
  }
});
