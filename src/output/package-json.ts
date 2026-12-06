import type { Manifest } from '../model/types.js';

/** Indentation of a JSON text: that of its first indented line; 2 spaces by default. */
function detectIndent(text: string): string {
  return /^([ \t]+)\S/m.exec(text)?.[1] ?? '  ';
}

/**
 * Sets `browserRequirements` in a package.json text (research R24): an existing key keeps its position, a
 * new key is appended; indentation, line endings and the final newline are kept. Pure.
 */
export function writeManifest(text: string, manifest: Manifest): string {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('package.json must contain a JSON object');
  const pkg = parsed as Record<string, unknown>;
  pkg.browserRequirements = manifest;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const body = JSON.stringify(pkg, null, detectIndent(text)).replace(/\n/g, eol);
  return /\r?\n$/.test(text) ? body + eol : body;
}
