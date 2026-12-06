import type { Report } from '../model/types.js';
import { reportToJson } from './json.js';
import { reportToSummary, type SummaryOptions } from './summary.js';
import { reportToText, type TextOptions } from './text.js';

export type ReportFormat = 'text' | 'json' | 'summary';

export function formatReport(report: Report, format: ReportFormat, options: TextOptions & SummaryOptions = {}): string {
  if (format === 'json') return reportToJson(report);
  return format === 'summary' ? reportToSummary(report, options) : reportToText(report, options);
}
