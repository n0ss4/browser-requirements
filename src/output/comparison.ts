import type { Comparison } from '../model/types.js';
import { comparisonToMarkdown, comparisonToText } from './markdown.js';

export function formatComparison(comparison: Comparison, format: 'text' | 'markdown' | 'json'): string {
  if (format === 'json') return `${JSON.stringify(comparison, null, 2)}\n`;
  return format === 'markdown' ? comparisonToMarkdown(comparison) : comparisonToText(comparison);
}
