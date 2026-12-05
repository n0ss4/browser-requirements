import path from 'node:path';
import { parseSync, type Comment, type ParserOptions, type Program } from 'oxc-parser';

export interface ParseError {
  message: string;
  line: number;
  column: number;
}

export interface ParsedFile {
  program: Program;
  comments: Comment[];
  errors: ParseError[];
  /** Converts a source offset into a 1-based line and column. */
  locate(offset: number): { line: number; column: number };
  /** Text of a 1-based line, without its line terminator. */
  lineText(line: number): string;
}

export const SUPPORTED_EXTENSIONS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx'] as const;

function optionsFor(file: string): ParserOptions {
  const ext = path.extname(file).toLowerCase();
  const lang: ParserOptions['lang'] = ext === '.tsx' ? 'tsx' : ext === '.ts' || ext === '.mts' || ext === '.cts' ? 'ts' : 'jsx';
  const sourceType: ParserOptions['sourceType'] =
    ext === '.mjs' || ext === '.mts' ? 'module' : ext === '.cjs' || ext === '.cts' ? 'commonjs' : 'unambiguous';
  // One AST shape (TS-ESTree with ranges) for every file, as required by the scope manager (research R1, R3).
  return { lang, sourceType, astType: 'ts', range: true, preserveParens: false };
}

/** Parses JavaScript or TypeScript source with oxc-parser. Never throws on syntax errors. */
export function parseFile(file: string, code: string): ParsedFile {
  const result = parseSync(file, code, optionsFor(file));

  const lineStarts = [0];
  for (let i = 0; i < code.length; i++) {
    if (code.charCodeAt(i) === 10) lineStarts.push(i + 1);
  }

  const locate = (offset: number) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((lineStarts[mid] ?? 0) <= offset) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, column: offset - (lineStarts[lo] ?? 0) + 1 };
  };

  const lineText = (line: number) => {
    const start = lineStarts[line - 1];
    if (start === undefined) return '';
    const next = lineStarts[line];
    return code.slice(start, next === undefined ? code.length : next).replace(/\r?\n$/, '');
  };

  const errors: ParseError[] = result.errors
    .filter((e) => e.severity === 'Error')
    .map((e) => ({ message: e.message, ...locate(e.labels[0]?.start ?? 0) }));

  return { program: result.program, comments: result.comments, errors, locate, lineText };
}
