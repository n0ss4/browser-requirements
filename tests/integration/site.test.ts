import http from 'node:http';
import type { AddressInfo } from 'node:net';
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FetchError, fetchText, isPublicAddress, parseTarget } from '../../src/remote/fetch.js';
import { analyzeUrl } from '../../src/remote/url.js';
import { createServer } from '../../src/web/server.js';
import type { SiteSummary } from '../../src/web/summary.js';

// A small site served from memory: a page, a classic script, a module that imports another, a stylesheet,
// a nomodule fallback that must not be read, and a few routes that misbehave.
const FILES: Record<string, { type: string; body: string }> = {
  '/': {
    type: 'text/html',
    body: `<!doctype html><html><head>
<link rel="stylesheet" href="/style.css">
<script src="/classic.js"></script>
<script type="module" src="/app/main.js"></script>
<script nomodule src="/legacy.js"></script>
</head><body><dialog open>hi</dialog><script>const sorted = [3, 1].toSorted();</script></body></html>`,
  },
  '/classic.js': { type: 'text/javascript', body: 'const groups = Object.groupBy([1, 2], (n) => n % 2);\nfunction vr(s, gl) { return new XRWebGLLayer(s, gl); }\n' },
  '/app/main.js': { type: 'text/javascript', body: "import { helper } from './helper.js';\nhelper();\n" },
  '/app/helper.js': { type: 'text/javascript', body: 'export function helper() { return structuredClone({ a: 1 }); }\n' },
  '/legacy.js': { type: 'text/javascript', body: 'Promise.withResolvers();\n' },
  '/style.css': { type: 'text/css', body: '.card { container-type: inline-size; }\n' },
  '/hop': { type: 'text/html', body: '' },
  '/big': { type: 'text/html', body: '<p>' + 'x'.repeat(4000) + '</p>' },
};

let site: http.Server;
let base: string;

beforeAll(async () => {
  site = http.createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    if (path === '/hop') {
      res.writeHead(302, { location: '/' });
      return res.end();
    }
    if (path === '/loop') {
      res.writeHead(302, { location: '/loop' });
      return res.end();
    }
    if (path === '/gzip') {
      res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' });
      return res.end(zlib.gzipSync('<p>compressed</p>'));
    }
    const file = FILES[path];
    if (!file) {
      res.writeHead(404);
      return res.end('missing');
    }
    res.writeHead(200, { 'content-type': file.type });
    res.end(file.body);
  });
  await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => site.close(() => resolve())));

const ROOT = path.join(import.meta.dirname, '..', '..');
const local = { publicOnly: false } as const;

describe('analyzeUrl (spec 009)', () => {
  it('reads the page, its scripts, followed module imports and stylesheets, but not nomodule fallbacks', async () => {
    const report = await analyzeUrl(base + '/', local);
    const host = new URL(base).host;
    expect(report.analyzed.url?.page).toBe(base + '/');
    const features = new Set(report.findings.map((f) => f.feature));
    expect(features).toContain('javascript.builtins.Object.groupBy');
    expect(features).toContain('api.structuredClone');
    expect(features).toContain('javascript.builtins.Array.toSorted');
    expect(features).toContain('html.elements.dialog');
    expect([...features].some((f) => f.startsWith('css.'))).toBe(true);
    expect(features).not.toContain('javascript.builtins.Promise.withResolvers');
    const files = new Set(report.findings.map((f) => f.location.file));
    expect(files).toContain(`${host}/app/helper.js`);
    expect(files).toContain(`${host}/(page)`);
    expect(report.analyzed.files).toBe(5);
    expect(report.unmapped).toEqual([]);
  });

  it('does not count what a current browser lacks: the site works there without it', async () => {
    const report = await analyzeUrl(base + '/', local);
    expect(report.options.worksToday).toBe(true);
    const xr = report.findings.find((f) => f.feature === 'api.XRWebGLLayer');
    expect(xr?.optional?.missingIn).toContain('firefox');
    expect(report.browsers.find((b) => b.browser === 'firefox')?.minimum).not.toBe('not-supported');
    expect(report.browsers.every((b) => !b.limitedBy.includes('api.XRWebGLLayer'))).toBe(true);
    const strict = await analyzeUrl(base + '/', { ...local, worksToday: false });
    expect(strict.browsers.find((b) => b.browser === 'firefox')?.minimum).toBe('not-supported');
  });

  it('produces a report that matches the report schema', async () => {
    const report = await analyzeUrl(base + '/', local);
    const ajv = new Ajv2020({ allErrors: true, strict: false });
    const validate = ajv.compile(JSON.parse(fs.readFileSync(path.join(ROOT, 'schemas', 'report-1.json'), 'utf8')));
    expect(validate(JSON.parse(JSON.stringify(report))), JSON.stringify(validate.errors)).toBe(true);
  });

  it('lists files over the limit as not fetched', async () => {
    const report = await analyzeUrl(base + '/', { ...local, maxFiles: 2 });
    expect(report.skipped.some((s) => s.reason.startsWith('Not fetched'))).toBe(true);
  });

  it('refuses private addresses by default, before connecting', async () => {
    await expect(analyzeUrl(base + '/')).rejects.toThrow(FetchError);
    await expect(analyzeUrl(base + '/')).rejects.toThrow(/private address/);
  });
});

describe('fetchText', () => {
  it('follows redirects, decompresses, and caps the size', async () => {
    expect((await fetchText(base + '/hop', local)).url).toBe(base + '/');
    expect((await fetchText(base + '/gzip', local)).body).toBe('<p>compressed</p>');
    await expect(fetchText(base + '/loop', local)).rejects.toThrow(/redirects/);
    await expect(fetchText(base + '/big', { ...local, maxBytes: 1000 })).rejects.toThrow(FetchError);
    await expect(fetchText(base + '/nothing-here', local)).rejects.toThrow(/404/);
  });

  it('only takes http and https addresses without credentials; a bare domain means https', () => {
    expect(parseTarget('example.com').href).toBe('https://example.com/');
    expect(() => parseTarget('file:///etc/passwd')).toThrow(FetchError);
    expect(() => parseTarget('ftp://example.com')).toThrow(FetchError);
    expect(() => parseTarget('https://user:pass@example.com')).toThrow(FetchError);
  });
});

describe('isPublicAddress', () => {
  it.each([
    ['8.8.8.8', true],
    ['142.250.184.4', true],
    ['2a00:1450:4003:80f::2004', true],
    ['127.0.0.1', false],
    ['10.1.2.3', false],
    ['172.16.0.1', false],
    ['192.168.1.1', false],
    ['169.254.169.254', false],
    ['100.64.0.1', false],
    ['0.0.0.0', false],
    ['::1', false],
    ['fd00::1', false],
    ['fe80::1', false],
    ['::ffff:127.0.0.1', false],
    ['::ffff:10.0.0.1', false],
  ])('%s → %s', (address, expected) => {
    expect(isPublicAddress(address)).toBe(expected);
  });
});

describe('web server', () => {
  let server: http.Server;
  let api: string;

  beforeAll(async () => {
    server = createServer({ allowPrivate: true, perMinute: 3 });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    api = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const post = (body: string) => fetch(api + '/api/analyze', { method: 'POST', headers: { 'content-type': 'application/json' }, body });

  it('serves the page with a strict content security policy', async () => {
    const response = await fetch(api + '/');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(await response.text()).toContain('<form id="form">');
    expect((await fetch(api + '/app.js')).headers.get('content-type')).toContain('javascript');
    expect((await fetch(api + '/nope')).status).toBe(404);
  });

  it('answers an analysis with the summary, rejects bad input, and limits each client', async () => {
    const ok = await post(JSON.stringify({ url: base + '/' }));
    expect(ok.status).toBe(200);
    const summary = (await ok.json()) as SiteSummary;
    expect(summary.page).toBe(base + '/');
    expect(summary.browsers.find((b) => b.browser === 'chrome')?.minimum).toMatch(/^\d/);
    expect((await post('not json')).status).toBe(400);
    expect((await post(JSON.stringify({ url: 'ftp://x' }))).status).toBe(422);
    expect((await post(JSON.stringify({ url: base + '/' }))).status).toBe(429);
  });

  it('refuses private addresses unless allowed', async () => {
    const strict = createServer();
    await new Promise<void>((resolve) => strict.listen(0, '127.0.0.1', resolve));
    try {
      const port = (strict.address() as AddressInfo).port;
      const response = await fetch(`http://127.0.0.1:${port}/api/analyze`, { method: 'POST', body: JSON.stringify({ url: base + '/' }) });
      expect(response.status).toBe(422);
      expect(((await response.json()) as { error: string }).error).toMatch(/private address/);
    } finally {
      await new Promise<void>((resolve) => strict.close(() => resolve()));
    }
  });
});
