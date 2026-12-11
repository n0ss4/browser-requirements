import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'parse5';
import type { DefaultTreeAdapterMap } from 'parse5';
import { analyzeOutput, type AnalyzeOptions } from '../analysis/analyze.js';
import type { OutputUnit, UnitLanguage } from '../analysis/units.js';
import { analyzeSource } from '../analysis/walk.js';
import type { Report } from '../model/types.js';
import { DEFAULT_USER_AGENT, FetchError, fetchText, parseTarget, type FetchLimits } from './fetch.js';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

export interface AnalyzeUrlOptions extends Pick<AnalyzeOptions, 'browsers' | 'includePolyfilled' | 'usage' | 'css' | 'html'>, FetchLimits {
  /** At most this many files besides the page. Default 60. */
  maxFiles?: number;
  /** A published site works in today's browsers: features missing in one of them don't count (spec 009). Default true. */
  worksToday?: boolean;
  /** All files together, decompressed. Default 25 MB. */
  maxTotalBytes?: number;
  /** Downloads at a time. Default 6. */
  concurrency?: number;
}

const JS_TYPES = new Set(['', 'module', 'text/javascript', 'application/javascript', 'text/ecmascript', 'application/ecmascript']);

interface Asset {
  url: string;
  language: Exclude<UnitLanguage, 'html'>;
  /** Fetched as a module (follow its imports). */
  module: boolean;
}

/**
 * What a published page needs (spec 009): the page itself (with its inline scripts and styles), the scripts
 * and stylesheets it loads, and the modules those scripts import, analysed as build output. Scripts marked
 * `nomodule` are left out: only browsers without modules run them. Code loaded by other means at run time
 * (script tags created by code, workers, iframes) is not followed.
 */
export async function analyzeUrl(input: string, options: AnalyzeUrlOptions = {}): Promise<Report> {
  const maxFiles = options.maxFiles ?? 60;
  const maxTotal = options.maxTotalBytes ?? 25_000_000;
  const limits: FetchLimits = { ...options };
  const page = await fetchText(parseTarget(input), limits);
  if (!/html|xml/i.test(page.contentType) && !/^\s*</.test(page.body)) throw new FetchError(`${page.url} is not an HTML page (${page.contentType || 'no content type'})`);

  const names = new Map<string, string>();
  const nameOf = (url: string, language: UnitLanguage) => {
    const known = names.get(url);
    if (known) return known;
    const u = new URL(url);
    // Readable in a table: long paths and queries (hashed bundle URLs) are shortened; the full URL is
    // the page's own business, and duplicates get a number.
    const pathPart = u.pathname.length > 48 ? `${u.pathname.slice(0, 24)}…${u.pathname.slice(-16)}` : u.pathname;
    const query = u.search.length > 16 ? `${u.search.slice(0, 12)}…` : u.search;
    let name = `${u.host}${pathPart}${query}`;
    if (language === 'html' && name.endsWith('/')) name += '(page)';
    const taken = new Set(names.values());
    for (let n = 2; taken.has(name); n++) name = `${name.replace(/ \(\d+\)$/, '')} (${n})`;
    names.set(url, name);
    return name;
  };

  const units: OutputUnit[] = [{ file: nameOf(page.url, 'html'), code: page.body, language: 'html', map: null }];
  const skipped: Report['skipped'] = [];
  let total = page.body.length;
  const queued = new Set<string>();
  const queue: Asset[] = [];
  const enqueue = (asset: Asset) => {
    if (queued.has(asset.url)) return;
    queued.add(asset.url);
    if (queued.size > maxFiles) {
      skipped.push({ file: nameOf(asset.url, asset.language), reason: `Not fetched: more than ${maxFiles} files` });
      return;
    }
    queue.push(asset);
  };
  for (const asset of pageAssets(page.body, page.url)) enqueue(asset);

  const fetchOne = async (asset: Asset) => {
    const file = nameOf(asset.url, asset.language);
    try {
      if (total > maxTotal) throw new FetchError(`more than ${Math.round(maxTotal / 1e6)} MB in all`);
      const fetched = await fetchText(asset.url, limits);
      total += fetched.body.length;
      units.push({ file, code: fetched.body, language: asset.language, map: null });
      if (asset.language === 'js' && asset.module) {
        for (const specifier of analyzeSource(`${file}.mjs`, fetched.body).specifiers) {
          if (!/^(\.{0,2}\/|https?:)/.test(specifier.value)) continue;
          enqueue({ url: new URL(specifier.value, fetched.url).href, language: 'js', module: true });
        }
      }
    } catch (error) {
      skipped.push({ file, reason: `Not fetched: ${(error as Error).message}` });
    }
  };
  const workers = Array.from({ length: options.concurrency ?? 6 }, async () => {
    for (let asset = queue.shift(); asset; asset = queue.shift()) await fetchOne(asset);
  });
  await Promise.all(workers);

  // An empty directory as root: no configuration, package or node_modules of whoever runs this applies.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'br-url-'));
  try {
    const report = await analyzeOutput({
      units,
      root,
      inherit: false,
      worksToday: options.worksToday ?? true,
      ...(options.browsers ? { browsers: options.browsers } : {}),
      ...(options.includePolyfilled !== undefined ? { includePolyfilled: options.includePolyfilled } : {}),
      ...(options.usage ? { usage: options.usage } : {}),
      ...(options.css ? { css: options.css } : {}),
      ...(options.html ? { html: options.html } : {}),
    });
    report.analyzed.url = { page: page.url, userAgent: options.userAgent ?? DEFAULT_USER_AGENT };
    report.analyzed.files = units.length;
    report.skipped = [...report.skipped, ...skipped].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
    // No published site ships its source maps to visitors; saying so for every file adds nothing.
    report.unmapped = [];
    return report;
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

/** The scripts, module preloads and stylesheets a page loads, as absolute http(s) URLs. */
function pageAssets(html: string, pageUrl: string): Asset[] {
  const assets: Asset[] = [];
  let base = pageUrl;
  const attr = (el: Element, name: string) => el.attrs.find((a) => a.name === name)?.value;
  const resolve = (href: string) => {
    try {
      const url = new URL(href.trim(), base);
      return url.protocol === 'http:' || url.protocol === 'https:' ? (url.hash = '', url.href) : undefined;
    } catch {
      return undefined;
    }
  };
  const visit = (node: Node) => {
    if ('tagName' in node) {
      const el = node;
      const tag = el.tagName;
      if (tag === 'base' && attr(el, 'href')) base = resolve(attr(el, 'href')!) ?? base;
      if (tag === 'script' && attr(el, 'src') !== undefined && attr(el, 'nomodule') === undefined) {
        const type = (attr(el, 'type') ?? '').trim().toLowerCase();
        const url = resolve(attr(el, 'src')!);
        if (url && JS_TYPES.has(type)) assets.push({ url, language: 'js', module: type === 'module' });
      }
      if (tag === 'link' && attr(el, 'href')) {
        const rel = (attr(el, 'rel') ?? '').toLowerCase().split(/\s+/);
        const url = resolve(attr(el, 'href')!);
        if (url && rel.includes('stylesheet') && !rel.includes('alternate')) assets.push({ url, language: 'css', module: false });
        if (url && rel.includes('modulepreload')) assets.push({ url, language: 'js', module: true });
      }
      if (tag === 'template') visit((el as DefaultTreeAdapterMap['template']).content);
    }
    if ('childNodes' in node) for (const child of node.childNodes) visit(child);
  };
  visit(parse(html));
  return assets;
}
