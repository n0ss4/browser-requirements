// Builds the app and checks the client-only summary (spec 002, quickstart US3).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
const out = execSync('npm run build 2>&1', { encoding: 'utf8', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } });
process.stdout.write(out);
const fail = (m) => { console.error(`FAIL: ${m}`); process.exit(1); };
if (!/Runs on Chrome 110\+ .*Firefox 115\+ .*limited by Array\.prototype\.toSorted/.test(out)) fail('no summary line with Chrome 110 / Firefox 115 limited by toSorted');
const report = JSON.parse(fs.readFileSync('br.json', 'utf8'));
if (report.analyzed.build?.tool !== 'next') fail('analyzed.build.tool is not next');
const toSorted = report.findings.find((f) => f.feature === 'javascript.builtins.Array.toSorted');
if (toSorted?.location.file !== 'app/sorted.jsx' || toSorted.origin.type !== 'project') fail(`toSorted not mapped to app/sorted.jsx: ${JSON.stringify(toSorted?.location)}`);
if (report.findings.some((f) => f.feature.startsWith('javascript.builtins.Iterator.'))) fail('a server-only feature is in the client report');
if (!report.analyzed.build.excluded.some((e) => e.reason === 'nomodule-polyfill')) fail('the nomodule polyfill chunk was not excluded');
console.log('OK next');
