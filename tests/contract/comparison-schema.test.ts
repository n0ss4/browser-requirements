import fs from 'node:fs';
import path from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, it, expect } from 'vitest';
import { analyze, compare, formatComparison } from '../../src/index.js';
import { FIXTURES } from '../helpers.js';

const SCHEMAS = path.join(import.meta.dirname, '..', '..', 'schemas');
const load = (name: string) => JSON.parse(fs.readFileSync(path.join(SCHEMAS, name), 'utf8'));
const ajv = new Ajv2020({ strict: false });
ajv.addSchema(load('report-1.json'), 'report-1.json');
const validate = ajv.compile(load('comparison-1.json'));

describe('comparison contract', () => {
  it('base → head and self comparisons validate against schemas/comparison-1.json', async () => {
    const base = await analyze({ paths: ['compare/base'], root: FIXTURES });
    const head = await analyze({ paths: ['compare/head'], root: FIXTURES });
    for (const c of [compare(base, head), compare(head, head)]) {
      validate(JSON.parse(formatComparison(c, 'json')));
      expect(validate.errors ?? []).toEqual([]);
    }
  });
});
