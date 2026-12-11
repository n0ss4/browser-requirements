import http from 'node:http';
import { FetchError } from '../remote/fetch.js';
import { analyzeUrl } from '../remote/url.js';
import { PAGE, SCRIPT, STYLE } from './assets.js';
import { summarize } from './summary.js';

export interface ServeOptions {
  port?: number;
  host?: string;
  /** Let visitors analyse private and loopback addresses. Only for a server nobody else can reach. Default false. */
  allowPrivate?: boolean;
  /** Analyses at a time; more get 429. Default 2. */
  concurrency?: number;
  /** Analyses per client address per minute. Default 10. */
  perMinute?: number;
  log?: (message: string) => void;
}

const HEADERS = {
  'content-security-policy': "default-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

/**
 * The web page and its API (spec 009): `GET /` the page, `POST /api/analyze` `{ "url": "…" }` → the summary.
 * Every download goes through the public-address check unless `allowPrivate`, so the server can't be used to
 * reach its own network (SSRF).
 */
export function createServer(options: ServeOptions = {}): http.Server {
  const concurrency = options.concurrency ?? 2;
  const perMinute = options.perMinute ?? 10;
  let running = 0;
  const recent = new Map<string, number[]>();

  const send = (res: http.ServerResponse, status: number, type: string, body: string) => {
    res.writeHead(status, { 'content-type': type, 'cache-control': status === 200 && type !== 'application/json' ? 'public, max-age=300' : 'no-store', ...HEADERS });
    res.end(body);
  };
  const json = (res: http.ServerResponse, status: number, value: unknown) => send(res, status, 'application/json', JSON.stringify(value));

  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/') return send(res, 200, 'text/html; charset=utf-8', PAGE);
    if (req.method === 'GET' && url.pathname === '/app.js') return send(res, 200, 'text/javascript; charset=utf-8', SCRIPT);
    if (req.method === 'GET' && url.pathname === '/app.css') return send(res, 200, 'text/css; charset=utf-8', STYLE);
    if (req.method === 'GET' && url.pathname === '/healthz') return send(res, 200, 'text/plain', 'ok');
    if (url.pathname !== '/api/analyze') return send(res, 404, 'text/plain', 'Not found');
    if (req.method !== 'POST') return json(res, 405, { error: 'Use POST' });

    const client = req.socket.remoteAddress ?? 'unknown';
    const now = Date.now();
    const times = (recent.get(client) ?? []).filter((t) => now - t < 60_000);
    if (times.length >= perMinute) return json(res, 429, { error: 'Too many analyses from your address: wait a minute.' });
    if (running >= concurrency) return json(res, 429, { error: 'The server is busy: try again in a few seconds.' });
    times.push(now);
    recent.set(client, times);
    if (recent.size > 10_000) recent.clear();

    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4096) return json(res, 413, { error: 'Request too large' });
    }
    let target: unknown;
    try {
      target = (JSON.parse(body) as { url?: unknown }).url;
    } catch {
      return json(res, 400, { error: 'Send JSON: { "url": "example.com" }' });
    }
    if (typeof target !== 'string' || target.trim() === '' || target.length > 2048) return json(res, 400, { error: 'Give a web address, such as example.com' });

    running++;
    const started = Date.now();
    try {
      const report = await analyzeUrl(target, { publicOnly: options.allowPrivate !== true });
      options.log?.(`analysed ${report.analyzed.url?.page} in ${Date.now() - started} ms`);
      return json(res, 200, summarize(report));
    } catch (error) {
      if (error instanceof FetchError) return json(res, 422, { error: error.message });
      options.log?.(`error analysing ${target}: ${(error as Error).stack ?? error}`);
      return json(res, 500, { error: 'The analysis failed. Please report the address if it keeps failing.' });
    } finally {
      running--;
    }
  });
}

/** Starts the server; resolves with its address once listening. */
export function serve(options: ServeOptions = {}): Promise<{ server: http.Server; url: string }> {
  const server = createServer(options);
  const host = options.host ?? '127.0.0.1';
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 3000, host, () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : options.port;
      resolve({ server, url: `http://${host.includes(':') ? `[${host}]` : host}:${port}/` });
    });
  });
}
