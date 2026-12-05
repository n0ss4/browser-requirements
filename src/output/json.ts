import type { Report } from '../model/types.js';

/** Deterministic JSON: fixed key order from construction, 2-space indent, trailing newline (FR-019). */
export function reportToJson(report: Report): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
