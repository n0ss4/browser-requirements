// Shared check for the Vite-based framework fixtures (spec 002, quickstart US3): run from the fixture dir.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const name = path.basename(process.cwd());
const out = execSync('npm run build 2>&1', { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', ASTRO_TELEMETRY_DISABLED: '1', NUXT_TELEMETRY_DISABLED: '1' } });
process.stdout.write(out);
const fail = (m) => { console.error(`FAIL ${name}: ${m}`); process.exit(1); };
const lines = out.split('\n').filter((l) => /Runs on /.test(l));
if (lines.length !== 1) fail(`expected one summary line, got ${lines.length}`);
if (!/Safari 16\+.*limited by [^)]*Array\.prototype\.toSorted/.test(lines[0])) fail(`summary is not Safari 16 limited by toSorted: ${lines[0]}`);
const report = JSON.parse(fs.readFileSync('br.json', 'utf8'));
if (report.analyzed.build?.tool !== 'vite') fail('analyzed.build.tool is not vite');
if (report.findings.some((f) => f.feature.startsWith('javascript.builtins.Iterator.'))) fail('a server-only feature is in the client report');
// Frameworks may call it too (Vue's reactive arrays); the app's own call must be among the findings.
const toSorted = report.findings.filter((f) => f.feature === 'javascript.builtins.Array.toSorted');
if (!toSorted.some((f) => f.origin.type === 'project')) fail(`toSorted is not attributed to the project: ${JSON.stringify(toSorted.map((f) => f.location))}`);
console.log(`OK ${name}`);
