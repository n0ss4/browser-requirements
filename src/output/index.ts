import type { Report } from '../model/types.js';
import { reportToJson } from './json.js';
import { reportToText, type TextOptions } from './text.js';

export function formatReport(report: Report, format: 'text' | 'json', options: TextOptions = {}): string {
  return format === 'json' ? reportToJson(report) : reportToText(report, options);
}
