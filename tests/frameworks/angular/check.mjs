// Builds the app, then runs the CLI on the browser output: Angular's builder accepts no plugins
// (spec 002, research R5). Checks the summary and that the server bundle stays out.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
const out = execSync('npm run build 2>&1', { encoding: 'utf8', env: { ...process.env, NG_CLI_ANALYTICS: 'false', NO_COLOR: '1' } });
process.stdout.write(out);
const fail = (m) => { console.error(`FAIL angular: ${m}`); process.exit(1); };
const line = out.split('\n').find((l) => /Runs on /.test(l));
if (!line || !/Safari 16\+.*limited by [^)]*Array\.prototype\.toSorted/.test(line)) fail(`summary is not Safari 16 limited by toSorted: ${line}`);
const report = JSON.parse(fs.readFileSync('br.json', 'utf8'));
if (report.findings.some((f) => f.feature.startsWith('javascript.builtins.Iterator.'))) fail('a server-only feature is in the client report');
if (!report.findings.some((f) => f.feature === 'javascript.builtins.Array.toSorted' && f.origin.type === 'project')) fail('toSorted is not attributed to the project');
console.log('OK angular');
