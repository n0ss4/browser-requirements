import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';
import { TOOL_VERSION } from '../version.js';

/** A download was refused or failed: a private address, too big, too slow, an HTTP error. */
export class FetchError extends Error {
  override name = 'FetchError';
}

export interface FetchLimits {
  /** Reject hosts that resolve to loopback, private, link-local or other non-public addresses. Default true. */
  publicOnly?: boolean;
  /** Per response, decompressed. Default 5 MB. */
  maxBytes?: number;
  /** Per request, including redirects. Default 10 s. */
  timeoutMs?: number;
  /** Default 5. */
  maxRedirects?: number;
  /** Default: a generic modern browser, so sites serve what browsers get. */
  userAgent?: string;
}

export interface Fetched {
  /** The final URL, after redirects. */
  url: string;
  status: number;
  contentType: string;
  body: string;
}

/**
 * Sites serve different code to different browsers (Google among them): ask as a current desktop browser,
 * which is what most visitors are, and name the tool so site owners can tell.
 */
export const DEFAULT_USER_AGENT = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 browser-requirements/${TOOL_VERSION}`;

/** Addresses a public server must never reach on a visitor's behalf (SSRF). */
export function isPublicAddress(address: string): boolean {
  const ip = address.startsWith('::ffff:') && net.isIPv4(address.slice(7)) ? address.slice(7) : address;
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number) as [number, number];
    return !(
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224
    );
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    return !(lower === '::' || lower === '::1' || /^f[cd]/.test(lower) || /^fe[89ab]/.test(lower) || lower.startsWith('ff') || lower.startsWith('64:ff9b:') || lower.startsWith('2001:db8'));
  }
  return false;
}

/** Normalises what a person types: `google.com` → `https://google.com/`. Only http and https. */
export function parseTarget(input: string): URL {
  const text = input.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    throw new FetchError(`not a web address: ${input}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new FetchError(`only http and https addresses can be analysed, not ${url.protocol}`);
  if (url.username || url.password) throw new FetchError('addresses with a user name or password are not analysed');
  url.hash = '';
  return url;
}

/**
 * Downloads one URL with Node's http/https. The address is checked when the connection is made (the
 * `lookup` hook), so a DNS answer that changes between check and connect (rebinding) is caught too.
 */
export async function fetchText(target: string | URL, limits: FetchLimits = {}): Promise<Fetched> {
  const maxRedirects = limits.maxRedirects ?? 5;
  const deadline = Date.now() + (limits.timeoutMs ?? 10_000);
  let url = typeof target === 'string' ? parseTarget(target) : target;
  for (let hop = 0; ; hop++) {
    const response = await request(url, limits, deadline);
    if (response.redirect) {
      if (hop >= maxRedirects) throw new FetchError(`too many redirects from ${url.href}`);
      url = parseTarget(new URL(response.redirect, url).href);
      continue;
    }
    if (response.status >= 400) throw new FetchError(`HTTP ${response.status} for ${url.href}`);
    return { url: url.href, status: response.status, contentType: response.contentType, body: response.body };
  }
}

function lookupFor(publicOnly: boolean): net.LookupFunction {
  return (hostname, options, callback) => {
    dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error, '', 4);
      const list = addresses as unknown as dns.LookupAddress[];
      const bad = publicOnly ? list.find((a) => !isPublicAddress(a.address)) : undefined;
      if (bad) return callback(new FetchError(`${hostname} resolves to a private address (${bad.address})`), '', 4);
      if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
      const first = list[0];
      if (!first) return callback(new FetchError(`${hostname} has no address`), '', 4);
      callback(null, first.address, first.family);
    });
  };
}

function request(url: URL, limits: FetchLimits, deadline: number): Promise<{ status: number; contentType: string; body: string; redirect?: string }> {
  const publicOnly = limits.publicOnly ?? true;
  const maxBytes = limits.maxBytes ?? 5_000_000;
  if (publicOnly && net.isIP(url.hostname.replace(/^\[|\]$/g, '')) && !isPublicAddress(url.hostname.replace(/^\[|\]$/g, ''))) {
    return Promise.reject(new FetchError(`${url.hostname} is a private address`));
  }
  const remaining = deadline - Date.now();
  if (remaining <= 0) return Promise.reject(new FetchError(`timed out fetching ${url.href}`));
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.get(
      url,
      {
        lookup: lookupFor(publicOnly),
        headers: { 'user-agent': limits.userAgent ?? DEFAULT_USER_AGENT, accept: '*/*', 'accept-encoding': 'gzip, deflate, br', 'accept-language': 'en' },
        timeout: remaining,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ status, contentType: '', body: '', redirect: res.headers.location });
        }
        const encoding = String(res.headers['content-encoding'] ?? '').toLowerCase();
        const stream = encoding === 'gzip' ? res.pipe(zlib.createGunzip()) : encoding === 'br' ? res.pipe(zlib.createBrotliDecompress()) : encoding === 'deflate' ? res.pipe(zlib.createInflate()) : res;
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            // Reject before destroying: once the response is complete, destroying the request emits no error.
            const mb = maxBytes >= 1e6 ? `${Math.round(maxBytes / 1e6)} MB` : `${maxBytes} bytes`;
            reject(new FetchError(`${url.href} is larger than ${mb}`));
            stream.removeAllListeners('data');
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });
        stream.on('end', () => resolve({ status, contentType: String(res.headers['content-type'] ?? ''), body: Buffer.concat(chunks).toString('utf8') }));
        stream.on('error', reject);
      },
    );
    req.on('timeout', () => req.destroy(new FetchError(`timed out fetching ${url.href}`)));
    req.on('error', (error) => reject(error instanceof FetchError ? error : new FetchError(`cannot fetch ${url.href}: ${(error as Error).message}`)));
  });
}
