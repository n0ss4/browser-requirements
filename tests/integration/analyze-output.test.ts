import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { analyze, analyzeOutput, ConfigError } from '../../src/index.js';
import { FIXTURES } from '../helpers.js';

const SHIP = path.join(FIXTURES, 'ship');
const unit = (dir: string, name: string) => {
  const file = `${dir}/${name}`;
  const code = fs.readFileSync(path.join(SHIP, file), 'utf8');
  const mapFile = path.join(SHIP, `${file}.map`);
  return { file, code, map: fs.existsSync(mapFile) ? fs.readFileSync(mapFile, 'utf8') : null };
};

describe('analyzeOutput: in-memory build output (FR-003, research R1)', () => {
  for (const dir of ['dist', 'dist-webpack']) {
    it(`gives the same report as analyze --kind output on ${dir}`, async () => {
      const files = fs.readdirSync(path.join(SHIP, dir)).filter((f) => f.endsWith('.js'));
      const fromDisk = await analyze({ paths: [dir], root: SHIP, kind: 'output' });
      const fromMemory = await analyzeOutput({ root: SHIP, units: files.map((f) => unit(dir, f)) });
      expect(fromMemory).toEqual(fromDisk);
    });
  }

  it('does not depend on the order units are given in', async () => {
    const units = ['nomap.js', 'inline.js', 'invalid.js'].map((f) => unit('dist-unmapped', f));
    const a = await analyzeOutput({ root: SHIP, units });
    const b = await analyzeOutput({ root: SHIP, units: [...units].reverse() });
    expect(a).toEqual(b);
  });

  it('rejects two units with the same file', async () => {
    const u = unit('dist', 'main.js');
    await expect(analyzeOutput({ root: SHIP, units: [u, u] })).rejects.toThrow(ConfigError);
  });

  it('records build information only when given', async () => {
    const units = [unit('dist', 'main.js')];
    expect((await analyzeOutput({ root: SHIP, units })).analyzed.build).toBeUndefined();
    const build = { tool: 'vite' as const, environment: 'client', excluded: [{ file: 'dist/server.js', reason: 'server-output' as const }] };
    expect((await analyzeOutput({ root: SHIP, units, build })).analyzed.build).toEqual(build);
  });
});
